import * as THREE from "three";

// Moving over the hill the way a map app does. One finger drags the ground;
// two pinch, twist and drag it at once, about the spot between them; two fingers slid up or down together tilt. A mouse drags with the left
// button, turns and tilts with the right, and zooms with the wheel.
export const LIMITS = { near: 55, far: 4200, flat: 0.15, low: 1.42 };
const SLOP = 6; // px of travel before a touch counts as a drag

export function mapGestures(element, camera, { ground, bounds, onChange, onActive, far = LIMITS.far }) {
  const state = { target: new THREE.Vector3(), distance: 900, polar: 0.84, heading: 0.42 };
  let embedded = true;

  const apply = () => {
    state.distance = THREE.MathUtils.clamp(state.distance, LIMITS.near, far);
    state.polar = THREE.MathUtils.clamp(state.polar, LIMITS.flat, LIMITS.low);
    state.target.x = THREE.MathUtils.clamp(state.target.x, -bounds.x, bounds.x);
    state.target.z = THREE.MathUtils.clamp(state.target.z, -bounds.z, bounds.z);
    camera.position.setFromSphericalCoords(state.distance, state.polar, state.heading).add(state.target);
    camera.position.y = Math.max(camera.position.y, ground(camera.position.x, camera.position.z) + 14);
    camera.lookAt(state.target);
    camera.updateMatrixWorld();
    onChange();
  };

  // Where the ray through a screen point meets the level of the target.
  const ray = new THREE.Raycaster();
  const under = (x, y) => {
    const box = element.getBoundingClientRect();
    ray.setFromCamera({ x: ((x - box.left) / box.width) * 2 - 1, y: 1 - ((y - box.top) / box.height) * 2 }, camera);
    const { origin, direction } = ray.ray;
    // Near the horizon a finger's width would be kilometres; hold it back.
    const fall = Math.min(direction.y, -0.16);
    return origin.clone().addScaledVector(direction, (state.target.y - origin.y) / fall);
  };
  // Slide the map with the finger: by how far it went on the glass, not by
  // where its ray lands, which near the horizon is nowhere steady.
  const pan = (dx, dy) => {
    const reach = (2 * state.distance * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))) / element.clientHeight;
    const across = dx * reach;
    const along = (dy * reach) / Math.max(0.45, Math.cos(state.polar));
    state.target.x += -Math.cos(state.heading) * across - Math.sin(state.heading) * along;
    state.target.z += Math.sin(state.heading) * across - Math.cos(state.heading) * along;
  };
  // Grow or turn the map about the ground under a screen point.
  const about = (point, factor, twist = 0) => {
    const held = under(point.x, point.y);
    const distance = THREE.MathUtils.clamp(state.distance * factor, LIMITS.near, far);
    const grown = distance / state.distance;
    const x = (state.target.x - held.x) * grown;
    const z = (state.target.z - held.z) * grown;
    state.target.x = held.x + x * Math.cos(twist) + z * Math.sin(twist);
    state.target.z = held.z - x * Math.sin(twist) + z * Math.cos(twist);
    state.distance = distance;
    state.heading += twist;
  };

  // Once the fingers lift, look at the hill itself again. The eye does not
  // move, so nothing jumps.
  const settle = () => {
    const eye = camera.position;
    const way = state.target.clone().sub(eye).normalize();
    const point = new THREE.Vector3();
    for (let t = 20; t < far * 1.45; t += Math.max(6, t * 0.02)) {
      point.copy(eye).addScaledVector(way, t);
      if (Math.abs(point.x) > bounds.x || Math.abs(point.z) > bounds.z) return;
      if (point.y <= ground(point.x, point.z)) {
        if (t < LIMITS.near || t > far) return;
        state.target.copy(point);
        state.distance = t;
        return;
      }
    }
  };

  const fingers = new Map();
  let gesture = null; // what the fingers on the glass are doing
  let glide = 0;
  let tapped = null;
  let dragged = false;
  let pending = 0; // the frame that will answer two moving fingers

  const stopGlide = () => { cancelAnimationFrame(glide); glide = 0; };
  const drop = () => { cancelAnimationFrame(pending); pending = 0; };
  const centre = () => {
    const [a, b] = [...fingers.values()];
    return {
      x: (a.x + b.x) / 2,
      y: (a.y + b.y) / 2,
      spread: Math.max(20, Math.hypot(b.x - a.x, b.y - a.y)),
      angle: Math.atan2(b.y - a.y, b.x - a.x),
    };
  };
  const begin = (leftover = false) => {
    drop();
    if (fingers.size === 1) {
      const [p] = fingers.values();
      // The finger left behind after two must mean it before the map moves.
      gesture = { kind: "one", start: { ...p }, last: { ...p }, moving: false, trail: [], slop: leftover ? 24 : SLOP, leftover };
    } else if (fingers.size === 2) {
      const pair = [...fingers.values()].map((p) => ({ ...p }));
      gesture = { kind: "two", mode: null, start: pair, from: centre(), last: centre(), turned: 0, twisting: false };
      dragged = true;
    } else gesture = null;
  };

  const down = (event) => {
    stopGlide();
    // A first finger means any still listed lifted without saying so.
    if (event.isPrimary) fingers.clear();
    if (!fingers.size) dragged = false;
    fingers.set(event.pointerId, { x: event.clientX, y: event.clientY, button: event.button, mouse: event.pointerType === "mouse" });
    begin();
    onActive(true);
  };

  // The second finger of a pinch may land on a button or the legend.
  const second = (event) => { if (fingers.size === 1 && !element.contains(event.target)) down(event); };

  const move = (event) => {
    const finger = fingers.get(event.pointerId);
    if (!finger || !gesture) return;
    finger.x = event.clientX;
    finger.y = event.clientY;

    if (gesture.kind === "one") {
      if (!gesture.moving) {
        const dx = finger.x - gesture.start.x;
        const dy = finger.y - gesture.start.y;
        if (Math.hypot(dx, dy) < gesture.slop) return;
        // In the page, an up or down swipe belongs to the page.
        if (embedded && !finger.mouse && Math.abs(dy) > Math.abs(dx)) { gesture = null; return; }
        gesture.moving = dragged = true;
        gesture.last = { x: finger.x, y: finger.y };
        element.setPointerCapture?.(event.pointerId);
        return;
      }
      const { last } = gesture;
      if (finger.mouse && (finger.button === 2 || event.ctrlKey)) {
        state.heading -= (finger.x - last.x) * 0.006;
        state.polar -= (finger.y - last.y) * 0.005;
        apply();
      } else {
        const before = state.target.clone();
        pan(finger.x - last.x, finger.y - last.y);
        apply();
        gesture.trail.push({ t: performance.now(), x: state.target.x - before.x, z: state.target.z - before.z });
        if (gesture.trail.length > 5) gesture.trail.shift();
      }
      gesture.last = { x: finger.x, y: finger.y };
      return;
    }

    // Each finger reports on its own; answering them one at a time would read
    // two fingers sliding together as a pinch and a twist, back and forth.
    pending ||= requestAnimationFrame(together);
  };

  const together = () => {
    pending = 0;
    if (gesture?.kind !== "two" || fingers.size !== 2) return;
    const now = centre();
    if (!gesture.mode) {
      const [a, b] = [...fingers.values()];
      const moved = [a, b].map((p, i) => ({ x: p.x - gesture.start[i].x, y: p.y - gesture.start[i].y }));
      const travel = Math.max(...moved.map((m) => Math.hypot(m.x, m.y)));
      if (travel < 10) return;
      // Tilting: side-by-side fingers going the same way, up or down.
      const level = Math.abs(Math.sin(gesture.from.angle)) < 0.35;
      const paired = moved.every((m) => Math.abs(m.y) > Math.abs(m.x) * 2 && Math.abs(m.y) > 8) && Math.sign(moved[0].y) === Math.sign(moved[1].y);
      if (level && paired && Math.abs(now.spread - gesture.from.spread) < 20) gesture.mode = "tilt";
      else if (travel > 14 || Math.abs(now.spread - gesture.from.spread) > 10) gesture.mode = "pinch";
      else return;
      // Nothing is thrown away: a pinch starts from where the fingers landed.
      if (gesture.mode === "tilt") gesture.last = now;
    }
    const { last } = gesture;
    if (gesture.mode === "tilt") {
      state.polar -= (now.y - last.y) * 0.004;
    } else {
      const twist = Math.atan2(Math.sin(now.angle - last.angle), Math.cos(now.angle - last.angle));
      gesture.turned += twist;
      // A pinch wobbles a little; only a real twist turns the map.
      gesture.twisting ||= Math.abs(gesture.turned) > 0.17;
      pan(now.x - last.x, now.y - last.y);
      about(now, last.spread / now.spread, gesture.twisting ? twist : 0);
    }
    apply();
    gesture.last = now;
  };

  // A flicked map keeps sliding and slows.
  const coast = (trail) => {
    const recent = trail.filter((step) => performance.now() - step.t < 90);
    if (recent.length < 2) return false;
    let x = recent.reduce((sum, step) => sum + step.x, 0) / recent.length;
    let z = recent.reduce((sum, step) => sum + step.z, 0) / recent.length;
    if (Math.hypot(x, z) < state.distance * 0.004) return false;
    const slide = () => {
      state.target.x += x;
      state.target.z += z;
      x *= 0.9;
      z *= 0.9;
      apply();
      if (Math.hypot(x, z) > state.distance * 0.0008) glide = requestAnimationFrame(slide);
      else rest();
    };
    glide = requestAnimationFrame(slide);
    return true;
  };
  const rest = () => {
    glide = 0;
    settle();
    onActive(false);
    onChange();
  };

  const zoomAt = (point, factor) => { about(point, factor); apply(); };

  const up = (event) => {
    // Answer the last movement of two fingers before one of them goes.
    if (pending && fingers.has(event.pointerId)) { cancelAnimationFrame(pending); together(); }
    if (!fingers.delete(event.pointerId)) return;
    const was = gesture;
    if (fingers.size) { begin(true); return; }
    gesture = null;
    if (event.type === "pointerup" && was?.kind === "one" && !was.moving && !dragged) {
      const point = { x: event.clientX, y: event.clientY };
      // Two taps close together: go in there.
      if (tapped && performance.now() - tapped.t < 300 && Math.hypot(point.x - tapped.x, point.y - tapped.y) < 30 && !event.target.closest("button")) {
        zoomAt(point, 0.55);
        tapped = null;
      } else tapped = { ...point, t: performance.now() };
    }
    if (!(was?.kind === "one" && was.moving && !was.leftover && coast(was.trail))) rest();
  };

  const wheel = (event) => {
    event.preventDefault();
    stopGlide();
    zoomAt({ x: event.clientX, y: event.clientY }, Math.exp(THREE.MathUtils.clamp(event.deltaY, -200, 200) * (event.ctrlKey ? 0.01 : 0.0016)));
    settle();
  };
  // A drag that ends on a name tag is not a tap on it.
  const click = (event) => { if (dragged) { event.stopPropagation(); event.preventDefault(); } };
  // Safari would otherwise scroll or zoom the whole page under two fingers.
  // (Never a lone touchstart: that would swallow the tap on a name tag.)
  const hold = (event) => { if (event.cancelable && (event.touches.length > 1 || (!embedded && event.type === "touchmove"))) event.preventDefault(); };
  const refuse = (event) => event.preventDefault();
  // A pinch with one finger on a button or the legend is still a pinch on the
  // map: the card as a whole never lets Safari zoom the page.
  const card = element.parentElement;
  const holdCard = (event) => { if (event.cancelable && event.touches.length > 1) event.preventDefault(); };

  const listeners = [
    [element, "pointerdown", down], [card, "pointerdown", second], [card, "pointermove", move],
    [window, "pointerup", up], [window, "pointercancel", up],
    [element, "wheel", wheel, { passive: false }], [element, "click", click, true],
    [element, "touchstart", hold, { passive: false }], [element, "touchmove", hold, { passive: false }],
    [element, "gesturestart", refuse], [element, "gesturechange", refuse],
    [element, "contextmenu", refuse],
    [card, "touchstart", holdCard, { passive: false }], [card, "touchmove", holdCard, { passive: false }],
    [card, "gesturestart", refuse], [card, "gesturechange", refuse],
  ];
  listeners.forEach(([node, type, handler, options]) => node.addEventListener(type, handler, options));

  return {
    state,
    apply() { stopGlide(); apply(); },
    zoom(factor) { stopGlide(); state.distance *= factor; apply(); onActive(false); },
    setEmbedded(value) {
      embedded = value;
      element.style.touchAction = value ? "pan-y" : "none";
      card.style.touchAction = element.style.touchAction;
      fingers.clear();
      drop();
      gesture = null;
      onActive(false);
    },
    dispose() {
      stopGlide();
      drop();
      listeners.forEach(([node, type, handler, options]) => node.removeEventListener(type, handler, options));
    },
  };
}
