import { createHashRouter } from "react-router-dom";
import FrontendLayout from "../layout/FrontendLayout";
import { page } from "./page";

// Each page is its own download, so opening one does not wait for the others.
const Home = page(() => import("../views/frontend/Home"));
const GlobeHome = page(() => import("../views/frontend/GlobeHome"));
const CountryHome = page(() => import("../views/frontend/CountryHome"));
const SpotDetail = page(() => import("../views/frontend/SpotDetail"));
const ResortDetail = page(() => import("../views/frontend/ResortDetail"));
const Planner = page(() => import("../views/frontend/Planner"));
const Hotel = page(() => import("../views/frontend/Hotel"));
const Wishlist = page(() => import("../views/frontend/Wishlist"));
const Prep = page(() => import("../views/frontend/Prep"));

export const router = createHashRouter([
    {
        path: '/',
        element: <FrontendLayout />,
        children: [
            {
                index: true,
                lazy: GlobeHome,
            },
            {
                path: 'japan',
                lazy: Home,
            },
            {
                path: 'resorts/:townId/:resortIndex',
                lazy: ResortDetail,
            },
            {
                path: 'planner',
                lazy: Planner,
            },
            {
                path: 'hotel',
                lazy: Hotel
            },
            {
                path: 'prep',
                lazy: Prep
            },
            {
                path: 'wishlist',
                lazy: Wishlist
            },
            // Every other country: its map, then the same four pages, each
            // with that country's own copy of the trip (see services/syncCode).
            {
                path: 'c/:country',
                lazy: CountryHome,
            },
            { path: 'c/:country/prep', lazy: Prep },
            { path: 'c/:country/planner', lazy: Planner },
            { path: 'c/:country/hotel', lazy: Hotel },
            { path: 'c/:country/wishlist', lazy: Wishlist },
            { path: 'c/:country/spot/:place/:spot', lazy: SpotDetail },

        ]
    }
])
