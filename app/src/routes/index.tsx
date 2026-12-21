import type { RouteObject } from "react-router-dom";
import S12Home from "./s12-home";
import S13Card from "./s13-card";
import S14Events from "./s14-events";
import S19Profile from "./s19-profile";
import More from "./more";
import S20Applications from "./s20-applications";
import S21Members from "./s21-members";
import S22Events from "./s22-events";

/** One file per screen (s12-home.tsx … s27-audit.tsx), registered here as each delivery step ships. */
export const memberRoutes: RouteObject[] = [
  { index: true, element: <S12Home /> },
  { path: "card", element: <S13Card /> },
  { path: "events", element: <S14Events /> },
  { path: "profile", element: <S19Profile /> },
  { path: "more", element: <More /> },
];
export const staffRoutes: RouteObject[] = [
  { path: "applications", element: <S20Applications /> },
  { path: "members", element: <S21Members /> },
  { path: "events", element: <S22Events /> },
];
