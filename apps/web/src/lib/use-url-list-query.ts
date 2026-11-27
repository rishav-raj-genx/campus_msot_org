"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useMemo } from "react";

import type { FilterShape, ListDefinition, ListQuery } from "@campus-msot/core/list";

/**
 * Keeps a ListQuery in the URL (shareable, back/forward friendly). Reading is lenient
 * (`fromSearchParams`), writing omits defaults. Uses `router.replace` without scrolling so paging
 * does not flood history or jump the page.
 *
 * `useSearchParams` needs a <Suspense> boundary above the component in statically rendered routes
 * (Next 16 docs).
 */
export function useUrlListQuery<S extends string, F extends FilterShape>(
  definition: ListDefinition<S, F>,
): [ListQuery<S, F>, (next: ListQuery<S, F>) => void] {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const query = useMemo(
    () => definition.fromSearchParams(new URLSearchParams(searchParams.toString())),
    [definition, searchParams],
  );

  const setQuery = useCallback(
    (next: ListQuery<S, F>) => {
      const qs = definition.toSearchParams(next).toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [definition, pathname, router],
  );

  return [query, setQuery];
}
