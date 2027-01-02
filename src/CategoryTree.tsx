import { Button, Group, Tooltip } from "@mantine/core";
import { ChevronDown, ChevronRight, Folder, FolderOpen, PenLine, Plus } from "lucide-react";
import * as React from "react";

import { categories } from "./catalog";
import { CategoryRow } from "./CategoryRow";
import { categoryKey, categoryTotals, type Entry, nestedBranches } from "./ledger";
import { RemoveButton } from "./RemovalDialog";
import { Tool, translate } from "./ui";
function styleVar(key: string, value: number) {
    return { [key]: value } as React.CSSProperties;
}
import type { WorkspaceProps } from "./Workspace";
export function useCategoryTree({
    kind,
    scope,
    prefs,
    pref,
    rows,
    paths,
    entries,
    parts,
    t,
    open,
    addChild,
    moveCategory,
    askRemoval,
}: Pick<
    WorkspaceProps,
    "prefs" | "pref" | "entries" | "parts" | "paths" | "t" | "moveCategory" | "askRemoval"
> & {
    scope: string;
    rows: Entry[];
    kind: string;
    open: React.MouseEventHandler<HTMLButtonElement>;
    addChild: React.MouseEventHandler<HTMLButtonElement>;
}) {
    const [local, saveLocal] = React.useState<number[]>();
    const folded = React.useMemo(() => {
        const saved = scope ? prefs.folded[scope] : local;
        if (saved || kind !== "category") {
            return new Set(saved);
        }
        return nestedBranches(rows);
    }, [scope, prefs.folded, local, kind, rows]);
    const fold = React.useCallback(
        (ids: number[]) => {
            if (scope) {
                pref({ folded: { ...prefs.folded, [scope]: ids } });
            } else {
                saveLocal(ids);
            }
        },
        [scope, pref, prefs.folded],
    );
    const hidden = React.useMemo(() => {
        const ids = new Set<number>();
        if (kind === "category" && folded.size) {
            for (const row of rows) {
                if (
                    paths
                        .get(categoryKey(row))
                        ?.some((node) => node.id !== row.id && folded.has(node.id))
                ) {
                    ids.add(row.id);
                }
            }
        }
        return ids;
    }, [kind, folded, paths, rows]);
    const tree = React.useMemo(
        () =>
            kind === "category"
                ? {
                      counts: categoryTotals(parts, paths),
                      direct: parts.reduce(
                          (map, p) => map.set(p.category, (map.get(p.category) ?? 0) + 1),
                          new Map<string, number>(),
                      ),
                      parents: new Set(rows.map((e) => e.parent)),
                  }
                : null,
        [parts, paths, rows, kind],
    );
    const toggles = React.useMemo(
        () =>
            new Map(
                (tree ? rows : []).map((row) => [
                    row.id,
                    () => {
                        const next = new Set(folded);
                        if (next.has(row.id)) {
                            next.delete(row.id);
                        } else {
                            next.add(row.id);
                        }
                        fold([...next]);
                    },
                ]),
            ),
        [tree, rows, folded, fold],
    );
    const expand = React.useCallback(() => fold([]), [fold]);
    const collapse = React.useCallback(
        () => fold(Array.from(tree?.parents ?? []).filter((id): id is number => id !== null)),
        [tree, fold],
    );
    return {
        hidden,
        branchActions: tree && rows.length > 0 && (
            <Group>
                <Button variant="default" onClick={expand} disabled={!folded.size}>
                    {t("Expand all", "Развернуть всё", "Розгорнути все")}
                </Button>
                <Button
                    variant="default"
                    onClick={collapse}
                    disabled={!rows.some((e) => tree.parents.has(e.id) && !folded.has(e.id))}
                >
                    {t("Collapse all", "Свернуть всё", "Згорнути все")}
                </Button>
            </Group>
        ),
        renderCategory: tree
            ? (e: Entry, filtered?: boolean) => {
                  if (e.id < 0) {
                      const c = categories[-e.id - 1];
                      return (
                          <div className="treeLine" key={c}>
                              <Folder size={18} />
                              <b>{translate(t, c)}</b>
                              <strong>{parts.filter((p) => p.category === c).length}</strong>
                          </div>
                      );
                  }
                  const path = paths.get(categoryKey(e)) ?? [e];
                  const depth = styleVar("--depth", path.length - 1);
                  const branch = tree.parents.has(e.id);
                  const closed = !filtered && folded.has(e.id);
                  const status = e.inactive
                      ? t("Inactive", "Неактивна", "Неактивна")
                      : t("Active", "Активна", "Активна");

                  return (
                      <CategoryRow
                          key={e.id}
                          entry={e}
                          paths={paths}
                          entries={entries}
                          save={moveCategory}
                          t={t}
                      >
                          <div className="treeLine" style={depth}>
                              {branch && !filtered ? (
                                  <Tool
                                      icon={closed ? ChevronRight : ChevronDown}
                                      label={
                                          (closed
                                              ? t("Expand", "Развернуть", "Розгорнути")
                                              : t("Collapse", "Свернуть", "Згорнути")) +
                                          " · " +
                                          e.name
                                      }
                                      click={toggles.get(e.id)!}
                                  />
                              ) : (
                                  <span className="leafMark">{path.length > 1 ? "└" : ""}</span>
                              )}
                              <button value={e.id} onClick={open} title={e.name}>
                                  {branch && !closed ? (
                                      <FolderOpen size={18} />
                                  ) : (
                                      <Folder size={18} />
                                  )}
                                  <b>{e.name}</b>
                                  <strong className="treeTotals">
                                      <Tooltip label={status}>
                                          <span className={e.inactive ? "paused" : "activeMark"}>
                                              ●{" "}
                                              {e.inactive
                                                  ? t("No", "Нет", "Ні")
                                                  : t("Yes", "Да", "Так")}
                                          </span>
                                      </Tooltip>
                                      <span>{tree.direct.get(categoryKey(e)) ?? 0}</span>
                                      <span>{tree.counts.get(e.id) ?? 0}</span>
                                  </strong>
                              </button>
                          </div>
                          <button
                              className="treeAction"
                              value={e.id}
                              onClick={open}
                              aria-label={t("Edit", "Изменить", "Змінити") + " · " + e.name}
                          >
                              <PenLine size={17} />
                          </button>
                          <button
                              className="treeAction"
                              value={e.id}
                              onClick={addChild}
                              aria-label={
                                  t(
                                      "New child category",
                                      "Добавить подкатегорию",
                                      "Додати підкатегорію",
                                  ) +
                                  " · " +
                                  e.name
                              }
                          >
                              <Plus size={17} />
                          </button>
                          <RemoveButton record={e} ask={askRemoval} t={t} />
                      </CategoryRow>
                  );
              }
            : null,
    };
}
