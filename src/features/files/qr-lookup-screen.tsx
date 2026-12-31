import { useQuery } from "@tanstack/react-query";
import { router, useLocalSearchParams, type Href } from "expo-router";
import { useEffect } from "react";

import { EmptyState, LoadingView } from "@/components/ui/feedback";
import { api } from "@/lib/api";

/** Where a scanned QR label lands: looks the binder up and opens it. */
export function QrLookupScreen() {
  const { token } = useLocalSearchParams<{ token: string }>();
  const lookup = useQuery({ queryKey: ["files", "qr", token], queryFn: () => api.get<{ id: number }>(`/files/by-qr/${encodeURIComponent(token ?? "")}`), retry: false });
  useEffect(() => {
    if (lookup.data) router.replace(`/files/${lookup.data.id}` as Href);
  }, [lookup.data]);
  if (lookup.isError) {
    return <EmptyState icon="qr" title="Binder not found" message="This label does not match a binder you can see. It may belong to another division." />;
  }
  return <LoadingView label="Opening binder…" />;
}
