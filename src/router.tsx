/*!
 * Project author: Juan Sebastian Martinez Quintero.
 * GWU (The George Washington University) project for Gallup.
 * Academic supervisor: Johnston Hall (jphall@gwu.edu).
 * Co-participants: Henry Polk, Sneha Pisal, Sowmya Vara.
 * Copyright (c) 2026 Juan Sebastian Martinez Quintero, original contributions only.
 * Third-party and generated code retain their own licenses. See LICENSE and NOTICE.
 */
import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { routeTree } from "./routeTree.gen";

export const getRouter = () => {
  const queryClient = new QueryClient();

  const router = createRouter({
    routeTree,
    context: { queryClient },
    scrollRestoration: true,
    defaultPreloadStaleTime: 0,
  });

  return router;
};
