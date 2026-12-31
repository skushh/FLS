import { useQuery } from "@tanstack/react-query";
import { Platform, StyleSheet, View } from "react-native";
import { SvgXml } from "react-native-svg";

import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Banner, LoadingView } from "@/components/ui/feedback";
import { Text } from "@/components/ui/text";
import { usePlaceNames } from "@/features/locations/types";
import { api } from "@/lib/api";
import { colors, font, radius, spacing } from "@/theme/tokens";
import { filesKey, periodText, type FileSummary } from "./types";

type Label = FileSummary & { qrUrl: string; qrSvg: string };

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** A print-ready page with the label at its real size (about 9 × 5 cm). */
function printLabel(l: Label, placeName: string) {
  const w = window.open("", "_blank", "width=520,height=420");
  if (!w) return false;
  const rows = [
    ["Category", l.categoryLabel],
    ["Period", periodText(l)],
    l.subOfficeName ? ["Sub-office", l.subOfficeName] : null,
    ["Location", placeName],
  ].filter(Boolean) as [string, string][];
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${escape(l.fileCode)}</title>
<style>
  @page { size: 90mm 50mm; margin: 0; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: Inter, "Segoe UI", Arial, sans-serif; color: #12243F; }
  .label { width: 90mm; height: 50mm; padding: 3.5mm; display: flex; gap: 3mm; border: 0.3mm dashed #c7cfdb; }
  .qr { width: 30mm; flex: none; display: flex; flex-direction: column; align-items: center; }
  .qr svg { width: 30mm; height: 30mm; }
  .dept { font-size: 6pt; letter-spacing: .06em; color: #5b6b84; text-transform: uppercase; margin-top: 1mm; text-align: center; }
  .info { flex: 1; min-width: 0; display: flex; flex-direction: column; }
  .code { font-size: 12pt; font-weight: 800; color: #1D4ED8; letter-spacing: .02em; }
  .title { font-size: 8.5pt; font-weight: 600; margin: 1mm 0 1.5mm; line-height: 1.2; max-height: 3.6em; overflow: hidden; }
  .row { font-size: 7pt; line-height: 1.35; display: flex; gap: 1.5mm; }
  .row b { color: #5b6b84; font-weight: 500; width: 15mm; flex: none; }
  @media print { .label { border: 0; } }
</style></head><body>
<div class="label">
  <div class="qr">${l.qrSvg}<div class="dept">FRSD File Library</div></div>
  <div class="info">
    <div class="code">${escape(l.fileCode)}</div>
    <div class="title">${escape(l.title)}</div>
    ${rows.map(([k, v]) => `<div class="row"><b>${escape(k)}</b><span>${escape(v)}</span></div>`).join("")}
  </div>
</div>
<script>window.onload = function () { window.focus(); window.print(); };</script>
</body></html>`);
  w.document.close();
  return true;
}

/** Shows the binder's label (QR + code) and prints it from the browser. */
export function LabelDialog({ fileId, onClose }: { fileId: number; onClose: () => void }) {
  const label = useQuery({ queryKey: [...filesKey, "label", fileId], queryFn: () => api.get<Label>(`/files/${fileId}/label`) });
  const l = label.data;
  const web = Platform.OS === "web";
  const place = usePlaceNames();
  const placeName = place.full(l?.locationPath);

  return (
    <Dialog
      visible
      onClose={onClose}
      title="Binder label"
      subtitle="Stick it on the spine. Scanning the QR code opens this binder."
      width={520}
      footer={
        <>
          <Button label="Close" variant="secondary" onPress={onClose} />
          {web && <Button label="Print label" icon="printer" onPress={() => l && printLabel(l, placeName)} disabled={!l} />}
        </>
      }
    >
      {label.isPending ? (
        <LoadingView />
      ) : label.isError ? (
        <Banner message={label.error instanceof Error ? label.error.message : "Could not load the label."} />
      ) : l ? (
        <>
          <View style={styles.label}>
            <View style={styles.qr}>
              <SvgXml xml={l.qrSvg} width={132} height={132} />
            </View>
            <View style={styles.info}>
              <Text style={styles.code}>{l.fileCode}</Text>
              <Text style={styles.title} numberOfLines={3}>{l.title}</Text>
              <Text style={styles.meta}>{l.categoryLabel}</Text>
              <Text style={styles.meta}>{periodText(l)}{l.subOfficeCode ? ` · ${l.subOfficeCode}` : ""}</Text>
              {l.locationPath && <Text style={styles.meta}>{placeName}</Text>}
            </View>
          </View>
          {!web && <Banner tone="info" icon="printer" message="Print labels from the web version of the File Library on an office computer." />}
        </>
      ) : null}
    </Dialog>
  );
}

const styles = StyleSheet.create({
  label: { flexDirection: "row", gap: spacing.lg, padding: spacing.lg, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, borderStyle: "dashed", backgroundColor: "#FFFFFF" },
  qr: { width: 132, height: 132 },
  info: { flex: 1, minWidth: 0, gap: 3 },
  code: { fontSize: font.size.lg, fontWeight: "800", color: colors.primary, letterSpacing: 0.3 },
  title: { fontSize: font.size.md, fontWeight: "600", color: colors.ink, marginBottom: 4 },
  meta: { fontSize: font.size.sm, color: colors.muted },
});
