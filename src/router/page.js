// A route that downloads its page when first opened. The site is redeployed
// often, which renames these files: a tab left open then asks for one that is
// gone, so load the page again, once, to get the new names.
export const page = (load) => async () => {
  try {
    const module = await load();
    sessionStorage.removeItem("page-reload");
    return { Component: module.default };
  } catch (error) {
    if (sessionStorage.getItem("page-reload")) throw error;
    sessionStorage.setItem("page-reload", "1");
    window.location.reload();
    return new Promise(() => {});
  }
};
