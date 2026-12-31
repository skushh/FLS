import { useQueryClient } from "@tanstack/react-query";
import { router, useLocalSearchParams, type Href } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Badge, Banner, Card, CardHeader, ErrorView, Field, LoadingView, PageHeader } from "@/components/ui/feedback";
import { Icon } from "@/components/ui/icon";
import { Select } from "@/components/ui/select";
import { Text } from "@/components/ui/text";
import { useAuth } from "@/features/auth/auth-context";
import { RequirePermission } from "@/features/auth/require-permission";
import { useLocations, usePlaceNames } from "@/features/locations/types";
import { useSubOffices } from "@/features/org/queries";
import { api } from "@/lib/api";
import { formatDate, formatDateTime } from "@/lib/format";
import { colors, font, radius, spacing } from "@/theme/tokens";
import { FileStatusBadge } from "./files-screen";
import { FileFormDialog } from "./file-form";
import { LabelDialog } from "./label-dialog";
import { LendDialog } from "@/features/loans/lend-dialog";
import { ReturnDialog } from "@/features/loans/return-dialog";
import { CONDITION_LABELS, dayText, dueText, officeToday, type Loan } from "@/features/loans/types";
import { FIELD_NAMES, filesKey, MONTHS, MOVEMENT_LABELS, periodText, STATUS_LABELS, useFile, type FileDetail, type FileField, type Movement } from "./types";

type Pending = "archive" | "restore" | "missing" | "found" | "label" | "edit" | "lend" | "receive" | null;

function fieldValue(f: FileField, v: unknown) {
  if (v === undefined || v === null || v === "") return "—";
  if (f.fieldType === "BOOLEAN") return v ? "Yes" : "No";
  if (f.fieldType === "DATE") return formatDate(String(v));
  if (f.fieldType === "NUMBER") return Number(v).toLocaleString("en-PH");
  return String(v);
}

/** Picks where a binder goes back to; empty keeps its last place. */
function PlacePicker({ value, onChange, current }: { value: number | null; onChange: (v: number | null) => void; current: string | null }) {
  const { data = [] } = useLocations(false);
  const place = usePlaceNames();
  const options = data
    .filter((l) => l.canHoldFiles && !l.archivedAt)
    .map((l) => ({ value: l.id, label: place.full(l.path) }))
    .sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }));
  return (
    <Select
      label="Put it back at"
      value={value}
      options={options}
      clearable
      placeholder={current ? `Its last place: ${place.full(current)}` : "Choose a location"}
      onChange={onChange}
    />
  );
}

/** One line of the history: what happened, who, where. */
function HistoryItem({ m, last, subOffices }: { m: Movement; last: boolean; subOffices: Map<number, string> }) {
  const names = usePlaceNames();
  const changes =
    m.movementType === "DETAILS_UPDATED" && m.afterData
      ? Object.keys(m.afterData).map((k) => {
          const show = (v: unknown) =>
            v == null || v === "" ? "empty" : k === "periodMonth" ? MONTHS[Number(v) - 1] : k === "subOfficeId" ? (subOffices.get(Number(v)) ?? String(v)) : typeof v === "object" ? "updated" : String(v);
          return `${FIELD_NAMES[k] ?? k}: ${show(m.beforeData?.[k])} → ${show(m.afterData?.[k])}`;
        })
      : [];
  const place = m.fromPath && m.toPath && m.fromPath !== m.toPath ? `${names.full(m.fromPath)} → ${names.full(m.toPath)}` : m.toPath ? names.full(m.toPath) : null;
  const tone = m.movementType === "MARKED_MISSING" ? colors.danger : m.movementType === "BORROWED" ? colors.accent : m.movementType === "ARCHIVED" ? colors.muted : m.movementType === "REGISTERED" ? colors.accent : colors.primary;
  return (
    <View style={styles.event}>
      <View style={styles.rail}>
        <View style={[styles.dot, { backgroundColor: tone }]} />
        {!last && <View style={styles.line} />}
      </View>
      <View style={styles.eventBody}>
        <View style={styles.eventHead}>
          <Text style={styles.eventTitle}>{MOVEMENT_LABELS[m.movementType]}</Text>
          <Text style={styles.eventTime}>{formatDateTime(m.occurredAt)}</Text>
        </View>
        <Text style={styles.eventMeta}>
          {m.actorName}
          {m.actorSubOffice ? ` · ${m.actorSubOffice}` : ""}
          {place ? ` · ${place}` : ""}
          {m.toStatus && m.fromStatus && m.toStatus !== m.fromStatus ? ` · ${STATUS_LABELS[m.fromStatus]} → ${STATUS_LABELS[m.toStatus]}` : ""}
        </Text>
        {changes.map((c) => (
          <Text key={c} style={styles.eventChange}>{c}</Text>
        ))}
        {!!m.reason && <Text style={styles.eventChange}>{/^Due d{4}-d{2}-d{2}$/.test(m.reason) ? `Due back ${dayText(m.reason.slice(4))}` : m.reason}</Text>}
        {!!m.remarks && <Text style={styles.eventRemarks}>“{m.remarks}”</Text>}
      </View>
    </View>
  );
}

/** The open loan: when it is due and, for those allowed, who has it. */
function LoanCard({ loan }: { loan: Loan }) {
  return (
    <Card>
      <CardHeader title="On loan" />
      <View style={styles.facts}>
        <Field label="Due back" value={<Badge label={dueText(loan, officeToday())} tone={loan.overdue ? "danger" : "info"} />} />
        <Field label="Borrowed" value={formatDate(loan.borrowedAt)} />
        {loan.borrower && <Field label="Borrower" value={`${loan.borrower.fullName} · ${loan.borrower.employeeNo}`} />}
        {loan.borrower && <Field label="Department" value={loan.borrower.departmentName} />}
        {loan.releasedByName && <Field label="Released by" value={loan.releasedByName} />}
        <Field label="Loan no." value={loan.loanNo} />
      </View>
      {!!loan.purpose && (
        <View style={styles.block}>
          <Text style={styles.blockLabel}>Purpose</Text>
          <Text style={styles.blockText}>{loan.purpose}</Text>
        </View>
      )}
      {!!loan.remarks && (
        <View style={styles.block}>
          <Text style={styles.blockLabel}>Note</Text>
          <Text style={styles.blockText}>{loan.remarks}</Text>
        </View>
      )}
      {!loan.borrower && <Text style={styles.whereNote}>Only the Administrator and the FRSD Head can see who has it.</Text>}
    </Card>
  );
}

function Actions({ file, onPick }: { file: FileDetail; onPick: (p: Pending) => void }) {
  const { can } = useAuth();
  const s = file.status;
  return (
    <View style={styles.actions}>
      {can("loan.release") && s === "AVAILABLE" && <Button label="Lend" icon="lend" onPress={() => onPick("lend")} />}
      {can("loan.receive") && s === "BORROWED" && file.loan && <Button label="Receive return" icon="receive" onPress={() => onPick("receive")} />}
      {can("file.print_label") && <Button label="Label" icon="qr" variant="secondary" onPress={() => onPick("label")} />}
      {can("file.mark_missing") && s === "AVAILABLE" && <Button label="Mark missing…" icon="alert" variant="secondary" onPress={() => onPick("missing")} />}
      {can("file.mark_missing") && s === "MISSING" && <Button label="Found it…" icon="check" variant="secondary" onPress={() => onPick("found")} />}
      {can("file.archive") && s === "AVAILABLE" && <Button label="Archive…" icon="archive" variant="secondary" onPress={() => onPick("archive")} />}
      {can("file.archive") && s === "ARCHIVED" && <Button label="Restore…" icon="restore" variant="secondary" onPress={() => onPick("restore")} />}
      {can("file.update") && s !== "ARCHIVED" && <Button label="Edit" icon="edit" onPress={() => onPick("edit")} />}
    </View>
  );
}

function FileDetailView({ id }: { id: number }) {
  const queryClient = useQueryClient();
  const file = useFile(id);
  const names = usePlaceNames();
  const { data: subOfficeList = [] } = useSubOffices();
  const [pending, setPending] = useState<Pending>(null);
  const [place, setPlace] = useState<number | null>(null);

  if (file.isPending) return <LoadingView />;
  if (file.isError) return <ErrorView error={file.error} onRetry={() => file.refetch()} />;
  const f = file.data;
  const subOffices = new Map(subOfficeList.map((s) => [s.id, s.name]));
  const refresh = () => queryClient.invalidateQueries({ queryKey: filesKey });
  const pick = (p: Pending) => {
    setPlace(null);
    setPending(p);
  };
  const act = (path: string, body: Record<string, unknown>) => api.post(`/files/${id}/${path}`, body).then(refresh);

  return (
    <View style={styles.page}>
      <View style={{ alignSelf: "flex-start" }}>
        <Button label="File Registry" icon="chevronLeft" variant="ghost" size="sm" onPress={() => (router.canGoBack() ? router.back() : router.replace("/files" as Href))} />
      </View>
      <PageHeader eyebrow={f.fileCode} title={f.title} subtitle={`${f.categoryLabel} · ${f.divisionName}`} actions={<Actions file={f} onPick={pick} />} />

      {f.loan?.overdue && <Banner tone="warning" icon="clock" message={`This binder is overdue: it was due back on ${dayText(f.loan.dueDate)}.`} />}
      {f.status === "MISSING" && <Banner message="This binder was marked missing. Use “Found it” once it turns up." />}
      {f.status === "ARCHIVED" && <Banner tone="warning" icon="archive" message={`Archived ${formatDate(f.archivedAt)}. It is hidden from the normal list and cannot be edited until restored.`} />}

      <View style={styles.columns}>
        <View style={styles.main}>
          <Card>
            <CardHeader title="Binder" />
            <View style={styles.facts}>
              <Field label="Status" value={<FileStatusBadge status={f.status} />} />
              <Field label="File code" value={f.fileCode} />
              <Field label="Category" value={f.categoryLabel} />
              <Field label="Period" value={periodText(f)} />
              {(f.subOfficeName || f.category.requiresSubOffice) && <Field label="Sub-office" value={f.subOfficeName ?? "—"} />}
              {(f.coverageFrom || f.coverageTo) && <Field label="Covers" value={`${formatDate(f.coverageFrom)} – ${formatDate(f.coverageTo)}`} />}
              <Field label="Date received" value={formatDate(f.dateReceived)} />
              <Field label="Registered" value={`${formatDate(f.createdAt)}${f.registeredByName ? ` by ${f.registeredByName}` : ""}`} />
              {f.updatedByName && <Field label="Last edited" value={`${formatDateTime(f.updatedAt)} by ${f.updatedByName}`} />}
            </View>
            {!!f.description && (
              <View style={styles.block}>
                <Text style={styles.blockLabel}>Description</Text>
                <Text style={styles.blockText}>{f.description}</Text>
              </View>
            )}
            {!!f.remarks && (
              <View style={styles.block}>
                <Text style={styles.blockLabel}>Remarks</Text>
                <Text style={styles.blockText}>{f.remarks}</Text>
              </View>
            )}
          </Card>

          {f.fields.length > 0 && (
            <Card>
              <CardHeader title="Details for this category" />
              <View style={styles.facts}>
                {f.fields.map((fd) => (
                  <Field key={fd.fieldKey} label={fd.archived ? `${fd.label} (no longer asked)` : fd.label} value={fieldValue(fd, f.metadata[fd.fieldKey])} />
                ))}
              </View>
            </Card>
          )}

          {f.loanHistory && f.loanHistory.length > 0 && (
            <Card>
              <CardHeader title="Past loans" subtitle="Visible only to the Administrator and the FRSD Head." />
              {f.loanHistory.map((l) => (
                <View key={l.id} style={styles.loanRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.loanWho}>{l.borrower ? `${l.borrower.fullName} · ${l.borrower.employeeNo}` : l.loanNo}</Text>
                    <Text style={styles.eventMeta}>
                      {formatDate(l.borrowedAt)} – {formatDate(l.returnedAt)}
                      {l.borrower ? ` · ${l.borrower.departmentName}` : ""}
                      {l.purpose ? ` · ${l.purpose}` : ""}
                    </Text>
                  </View>
                  {l.condition && l.condition !== "GOOD" && <Badge label={CONDITION_LABELS[l.condition]} tone="warning" />}
                </View>
              ))}
            </Card>
          )}

          {f.movements && (
            <Card>
              <CardHeader title="History" subtitle="Every registration, edit and move. Entries can never be changed." />
              {f.movements.length ? (
                f.movements.map((m, i) => <HistoryItem key={m.id} m={m} last={i === f.movements!.length - 1} subOffices={subOffices} />)
              ) : (
                <Text style={styles.muted}>No history yet.</Text>
              )}
            </Card>
          )}
        </View>

        <View style={styles.side}>
          {f.loan && <LoanCard loan={f.loan} />}
          <Card>
            <CardHeader title="Where it is" />
            {f.locationPath ? (
              <View style={styles.where}>
                <View style={styles.whereIcon}>
                  <Icon name="mapPin" size={20} color={colors.primary} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.whereName}>{names.inside(f.locationPath)}</Text>
                  {f.locationPath.includes("/") && <Text style={styles.whereType}>{names.top(f.locationPath)}</Text>}
                </View>
              </View>
            ) : (
              <Text style={styles.muted}>No location recorded.</Text>
            )}
            {f.locationPath && (
              <View style={styles.crumbs}>
                {names.parts(f.locationPath).map((part, i, all) => (
                  <View key={`${part}-${i}`} style={styles.crumbRow}>
                    <Text style={[styles.crumb, i === all.length - 1 && styles.crumbLast]}>{part}</Text>
                    {i < all.length - 1 && <Icon name="chevronRight" size={12} color={colors.subtle} />}
                  </View>
                ))}
              </View>
            )}
            {f.status !== "AVAILABLE" && f.locationPath && (
              <Text style={styles.whereNote}>{f.status === "MISSING" ? "Last known place." : f.status === "ARCHIVED" ? "Where it was when archived." : "Its home location."}</Text>
            )}
          </Card>
        </View>
      </View>

      {pending === "lend" && f.status === "AVAILABLE" && <LendDialog file={f} onClose={() => setPending(null)} />}
      {pending === "receive" && f.loan && <ReturnDialog loan={f.loan} fileCode={f.fileCode} fileTitle={f.title} homePath={f.locationPath} onClose={() => setPending(null)} />}
      {pending === "label" && <LabelDialog fileId={id} onClose={() => setPending(null)} />}
      {/* Keyed by version so a reload after someone else's save starts from their copy. */}
      {pending === "edit" && f.status !== "ARCHIVED" && <FileFormDialog key={f.version} mode="edit" file={f} onClose={() => setPending(null)} />}
      {pending === "archive" && <ConfirmDialog
        visible
        title={`Archive ${f.fileCode}?`}
        message="It leaves the normal list and can no longer be edited, borrowed or moved. The FRSD Head is notified. You can restore it later."
        confirmLabel="Archive binder"
        danger
        withRemarks
        onConfirm={(remarks) => act("archive", { remarks: remarks || null })}
        onClose={() => setPending(null)}
      />}
      {pending === "missing" && <ConfirmDialog
        visible
        title={`Mark ${f.fileCode} as missing?`}
        message="Use this when the binder is not where the system says it is. The FRSD Head is notified."
        confirmLabel="Mark missing"
        danger
        withRemarks
        remarksRequired
        remarksLabel="What happened? (saved in the history)"
        onConfirm={(remarks) => act("missing", { remarks })}
        onClose={() => setPending(null)}
      />}
      {(pending === "found" || pending === "restore") && <ConfirmDialog
        visible
        title={pending === "found" ? `Found ${f.fileCode}?` : `Restore ${f.fileCode}?`}
        message={
          <View style={{ gap: spacing.md }}>
            <Text style={styles.dialogText}>{pending === "found" ? "It becomes available again." : "It returns to the normal list and becomes available."} Choose where it is now, or leave empty if it is back in its last place.</Text>
            <PlacePicker value={place} onChange={setPlace} current={f.locationPath} />
          </View>
        }
        confirmLabel={pending === "found" ? "Mark as found" : "Restore binder"}
        withRemarks
        remarksLabel="Note (optional)"
        onConfirm={(remarks) => act(pending === "found" ? "found" : "restore", { remarks: remarks || null, locationId: place })}
        onClose={() => setPending(null)}
      />}
    </View>
  );
}

export default function FileDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <RequirePermission anyOf={["file.view"]}>
      <FileDetailView id={Number(id)} />
    </RequirePermission>
  );
}

const styles = StyleSheet.create({
  page: { gap: spacing.lg, alignItems: "stretch" },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  columns: { flexDirection: "row", flexWrap: "wrap", gap: spacing.lg, alignItems: "flex-start" },
  main: { flexGrow: 3, flexBasis: 480, gap: spacing.lg, minWidth: 0 },
  side: { flexGrow: 1, flexBasis: 260, gap: spacing.lg },
  facts: { flexDirection: "row", flexWrap: "wrap", rowGap: spacing.lg, columnGap: spacing.xl },
  block: { marginTop: spacing.lg, gap: 4 },
  blockLabel: { fontSize: font.size.xs, color: colors.muted, fontWeight: "500" },
  blockText: { fontSize: font.size.md, color: colors.text, lineHeight: 21 },
  muted: { color: colors.muted, fontSize: font.size.sm },
  where: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  whereIcon: { width: 40, height: 40, borderRadius: radius.md, alignItems: "center", justifyContent: "center", backgroundColor: colors.primaryTint },
  whereName: { fontSize: font.size.md, fontWeight: "600", color: colors.ink },
  whereType: { fontSize: font.size.sm, color: colors.muted },
  crumbs: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 4, marginTop: spacing.md },
  crumbRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  crumb: { fontSize: font.size.sm, color: colors.muted, fontWeight: "600" },
  crumbLast: { color: colors.primary },
  whereNote: { marginTop: spacing.sm, fontSize: font.size.xs, color: colors.muted },
  loanRow: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingVertical: spacing.md, borderTopWidth: 1, borderTopColor: colors.divider },
  loanWho: { fontSize: font.size.md, fontWeight: "600", color: colors.ink },
  event: { flexDirection: "row", gap: spacing.md },
  rail: { width: 12, alignItems: "center" },
  dot: { width: 10, height: 10, borderRadius: 5, marginTop: 5 },
  line: { flex: 1, width: 2, backgroundColor: colors.divider, marginTop: 4 },
  eventBody: { flex: 1, paddingBottom: spacing.lg, gap: 2 },
  eventHead: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", gap: spacing.sm },
  eventTitle: { fontSize: font.size.md, fontWeight: "600", color: colors.ink },
  eventTime: { fontSize: font.size.xs, color: colors.muted },
  eventMeta: { fontSize: font.size.sm, color: colors.muted },
  eventChange: { fontSize: font.size.sm, color: colors.text },
  eventRemarks: { fontSize: font.size.sm, color: colors.text, fontStyle: "italic" },
  dialogText: { color: colors.text, fontSize: font.size.md, lineHeight: 21 },
});
