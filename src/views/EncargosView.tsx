import { type FormEvent, useMemo, useRef, useState } from "react";
import { WorkerPicker } from "../components/WorkerPicker";
import { addDaysISO, formatDateES, todayISO } from "../lib/dates";
import {
  etiquetaCantidad,
  formatEncargoNumero,
  getOrderBadgeStyle,
  parseEncargoLineas,
  serializeEncargoLineas,
  siguienteNumeroEncargo,
  totalesBusquedaProducto,
  type EncargoLinea,
  type EncargoUnidad,
} from "../lib/orders";
import { useLang } from "../i18n/LangStore";
import { useAppStore } from "../store/AppStore";
import type { EncargoEstado, EncargoItem } from "../types";

function sortEncargos(list: EncargoItem[]) {
  const today = todayISO();
  return [...list].sort((a, b) => {
    const aToday = a.diaISO === today ? 0 : 1;
    const bToday = b.diaISO === today ? 0 : 1;
    if (aToday !== bToday) return aToday - bToday;
    const pend = (e: EncargoItem) => (e.estado === "Pendiente" ? 0 : e.estado === "Preparado" ? 1 : 2);
    if (pend(a) !== pend(b)) return pend(a) - pend(b);
    return a.diaISO.localeCompare(b.diaISO);
  });
}

function soloDigitos(texto: string) {
  return texto.replace(/\D/g, "");
}

function faltaClienteOTelefono(cliente: string, telefono: string, t: (k: string) => string): string | null {
  if (!cliente.trim()) return t("enc.needClient");
  if (soloDigitos(telefono).length < 9) return t("enc.needPhone");
  return null;
}

function FiltroFechaEncargos({
  value,
  onChange,
}: {
  value: string;
  onChange: (iso: string) => void;
}) {
  const { t } = useLang();
  return (
    <div className="flex w-full flex-wrap items-end gap-2 sm:w-auto">
      <label className="relative min-w-[11rem] flex-1">
        <span className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-slate-500">{t("enc.dateLabel")}</span>
        <input
          type="date"
          lang="es-ES"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className={`w-full rounded-xl border-2 border-slate-300 px-3 py-2 text-sm font-bold ${value ? "text-slate-900" : "text-transparent"}`}
        />
        {!value ? (
          <span className="pointer-events-none absolute bottom-2.5 left-3 text-sm font-bold text-slate-400">dd/mm/aa</span>
        ) : null}
      </label>
      <button
        type="button"
        onClick={() => onChange("")}
        className="rounded-xl bg-slate-100 px-3 py-2 text-xs font-extrabold text-slate-700"
      >
        {t("enc.reset")}
      </button>
    </div>
  );
}

function coincideProducto(producto: string, busqueda: string) {
  const q = busqueda.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
  if (!q) return false;
  return producto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().includes(q);
}

function EncargoChecklist({
  order,
  onToggle,
  busqueda = "",
}: {
  order: EncargoItem;
  onToggle?: (index: number) => void;
  busqueda?: string;
}) {
  const { t } = useLang();
  const filas = parseEncargoLineas(order.producto, order.cantidad, order.hechas)
    .map((linea, index) => ({ linea, index }))
    .filter(({ linea }) => linea.producto || linea.cantidad);
  if (!filas.length) return null;
  const hechas = filas.filter(({ linea }) => linea.hecha).length;
  const quedan = filas.length - hechas;
  const buscando = busqueda.trim().length > 0;
  return (
    <div className="mt-2">
      <p className={`mb-1.5 text-xs font-extrabold ${quedan === 0 ? "text-emerald-700" : "text-slate-500"}`}>
        {quedan === 0 ? t("enc.allDone") : t("enc.progress", { done: hechas, total: filas.length, left: quedan })}
      </p>
      <ul className="overflow-hidden rounded-xl border border-slate-200">
        {filas.map(({ linea, index }, i) => {
          const coincide = buscando && coincideProducto(linea.producto, busqueda);
          const fondo = coincide ? "bg-brand-light" : linea.hecha ? "bg-emerald-50" : "bg-white";
          return (
            <li key={`${linea.producto}-${index}`}>
              <button
                type="button"
                aria-pressed={linea.hecha}
                onClick={() => onToggle?.(index)}
                className={`flex w-full items-center gap-3 px-3 py-2.5 text-left ${i > 0 ? "border-t border-slate-100" : ""} ${fondo} ${coincide ? "border-l-4 border-l-brand" : ""} ${onToggle ? "" : "cursor-default"}`}
              >
                <span
                  className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md border-2 text-sm font-extrabold ${linea.hecha ? "border-emerald-600 bg-emerald-600 text-white" : "border-slate-300 text-transparent"}`}
                >
                  ✓
                </span>
                <span
                  className={`min-w-0 flex-1 text-base font-extrabold leading-snug ${coincide ? "text-brand" : linea.hecha ? "text-slate-400" : buscando ? "text-slate-500" : ""} ${linea.hecha ? "line-through" : ""}`}
                >
                  {linea.producto}
                </span>
                {etiquetaCantidad(linea) ? (
                  <span className={`shrink-0 text-sm font-bold ${coincide ? "text-brand" : linea.hecha ? "text-slate-400" : "text-slate-600"}`}>
                    {etiquetaCantidad(linea)}
                  </span>
                ) : null}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function LineasEncargoEditor({
  lineas,
  onChange,
  compact = false,
}: {
  lineas: EncargoLinea[];
  onChange: (lineas: EncargoLinea[]) => void;
  compact?: boolean;
}) {
  const { t } = useLang();
  function patch(i: number, campo: keyof EncargoLinea, valor: string) {
    onChange(lineas.map((l, idx) => (idx === i ? { ...l, [campo]: valor } : l)));
  }
  function setUnidad(i: number, unidad: EncargoUnidad) {
    onChange(lineas.map((l, idx) => (idx === i ? { ...l, unidad } : l)));
  }
  const pad = compact ? "py-2" : "py-3";
  return (
    <div className="space-y-2">
      <p className={`block font-bold ${compact ? "text-sm" : "text-base"}`}>{t("enc.lines")}</p>
      {lineas.map((l, i) => (
        <div key={i} className="space-y-2 rounded-xl border-2 border-slate-200 p-2">
          <input
            required={i === 0}
            value={l.producto}
            onChange={(e) => patch(i, "producto", e.target.value)}
            placeholder={t("enc.product", { n: i + 1 })}
            className={`w-full rounded-xl border-2 px-3 ${pad}`}
          />
          <div className="flex gap-2">
            <input
              required={i === 0}
              value={l.cantidad}
              onChange={(e) => patch(i, "cantidad", e.target.value)}
              inputMode="decimal"
              placeholder={t("enc.qty")}
              className={`w-20 shrink-0 rounded-xl border-2 px-3 font-extrabold ${pad} sm:w-24`}
            />
            <button
              type="button"
              onClick={() => setUnidad(i, "ud")}
              className={`flex-1 rounded-xl border-2 text-xs font-extrabold ${l.unidad === "ud" ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200"}`}
            >
              {t("enc.ud")}
            </button>
            <button
              type="button"
              onClick={() => setUnidad(i, "kg")}
              className={`flex-1 rounded-xl border-2 text-xs font-extrabold ${l.unidad === "kg" ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200"}`}
            >
              {t("enc.kg")}
            </button>
            {lineas.length > 1 ? (
              <button
                type="button"
                onClick={() => onChange(lineas.filter((_, idx) => idx !== i))}
                className="shrink-0 rounded-xl bg-red-50 px-2 text-xs font-extrabold text-red-700"
                aria-label="Quitar esta línea"
              >
                ✕
              </button>
            ) : null}
          </div>
        </div>
      ))}
      <button
        type="button"
        onClick={() => onChange([...lineas, { producto: "", cantidad: "", unidad: "ud", hecha: false }])}
        className="w-full rounded-xl border-2 border-dashed border-brand/40 py-2 text-sm font-extrabold text-brand"
      >
        {t("enc.addLine")}
      </button>
    </div>
  );
}

export function EncargosView() {
  const {
    data,
    worker,
    saveEncargo,
    updateEncargo,
    changeOrderStatus,
    deleteEncargo,
    restoreEncargo,
    purgeEncargo,
    toggleEncargoLinea,
    showToast,
    openConfirm,
  } = useAppStore();
  const { t } = useLang();
  const [tab, setTab] = useState<"activos" | "entregados" | "papelera" | "nuevo">("activos");
  const [busqueda, setBusqueda] = useState("");
  const [busquedaTel, setBusquedaTel] = useState("");
  const [filtroEstado, setFiltroEstado] = useState<"Todos" | "Pendiente" | "Preparado">("Todos");
  const [filtroFecha, setFiltroFecha] = useState("");
  const [dia, setDia] = useState(addDaysISO(todayISO(), 1));
  const [lineas, setLineas] = useState<EncargoLinea[]>([{ producto: "", cantidad: "", unidad: "ud", hecha: false }]);
  const [cliente, setCliente] = useState("");
  const [telefono, setTelefono] = useState("");
  const [persona, setPersona] = useState(worker.nombre);
  const [obs, setObs] = useState("");
  const [estado, setEstado] = useState<Extract<EncargoEstado, "Pendiente" | "Preparado">>("Pendiente");
  const [edit, setEdit] = useState<EncargoItem | null>(null);
  const [guardando, setGuardando] = useState(false);
  const guardandoRef = useRef(false);
  const ultimoGuardado = useRef<{ key: string; at: number } | null>(null);
  const siguienteNumero = siguienteNumeroEncargo(data.encargos, dia);

  const normalizar = (texto: string) =>
    texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

  const filtrar = (list: EncargoItem[], aplicarEstado: boolean) => {
    const q = normalizar(busqueda);
    const telQ = soloDigitos(busquedaTel);
    return list.filter((o) => {
      const statusOk = !aplicarEstado || filtroEstado === "Todos" || o.estado === filtroEstado;
      const fechaOk = !filtroFecha || o.diaISO === filtroFecha;
      const textOk =
        !q ||
        normalizar([o.producto, o.numero, o.cantidad, o.cliente, o.telefono, o.persona, o.obs, o.dia].join(" ")).includes(q);
      const telOk = !telQ || soloDigitos(o.telefono).includes(telQ);
      return statusOk && fechaOk && textOk && telOk;
    });
  };

  const vivos = data.encargos.filter((o) => !o.eliminadoAt);
  const activos = useMemo(
    () => sortEncargos(filtrar(vivos.filter((o) => o.estado !== "Entregado"), true)),
    [vivos, busqueda, busquedaTel, filtroEstado, filtroFecha],
  );
  const entregados = useMemo(
    () =>
      filtrar(
        vivos.filter((o) => o.estado === "Entregado"),
        false,
      ).sort((a, b) => b.numeroInt - a.numeroInt),
    [vivos, busqueda, busquedaTel, filtroFecha],
  );
  const papelera = useMemo(
    () =>
      filtrar(
        data.encargos.filter((o) => o.eliminadoAt),
        false,
      ).sort((a, b) => (b.eliminadoAt ?? "").localeCompare(a.eliminadoAt ?? "")),
    [data.encargos, busqueda, busquedaTel, filtroFecha],
  );
  const nActivos = vivos.filter((o) => o.estado !== "Entregado").length;
  const nEntregados = vivos.filter((o) => o.estado === "Entregado").length;
  const nPapelera = data.encargos.filter((o) => o.eliminadoAt).length;
  const totalBusqueda = useMemo(() => {
    const lista = tab === "entregados" ? entregados : tab === "papelera" ? papelera : activos;
    const tot = totalesBusquedaProducto(lista, busqueda);
    if (!tot) return null;
    if (tot.ud > 0 && tot.kg > 0) return t("enc.totalBoth", { ud: tot.udTxt, kg: tot.kgTxt, name: tot.nombre });
    if (tot.kg > 0) return t("enc.totalKg", { kg: tot.kgTxt, name: tot.nombre });
    return t("enc.totalUd", { ud: tot.udTxt, name: tot.nombre });
  }, [tab, activos, entregados, papelera, busqueda, t]);

  async function handleSubmit(e?: FormEvent) {
    e?.preventDefault();
    if (guardandoRef.current) return;
    const packed = serializeEncargoLineas(lineas);
    const faltaContacto = faltaClienteOTelefono(cliente, telefono, t);
    if (faltaContacto) {
      showToast(t("enc.missingClient"), faltaContacto, "bg-red-600");
      return;
    }
    if (!packed.producto.trim()) {
      showToast(t("enc.missingProduct"), t("enc.needProduct"), "bg-red-600");
      return;
    }
    const clave = [cliente.trim(), telefono.trim(), packed.producto, packed.cantidad, dia, estado].join("|");
    const ahora = Date.now();
    if (ultimoGuardado.current && ultimoGuardado.current.key === clave && ahora - ultimoGuardado.current.at < 8000) {
      showToast(t("enc.saved"), t("enc.alreadySaved"));
      setTab("activos");
      return;
    }
    guardandoRef.current = true;
    ultimoGuardado.current = { key: clave, at: ahora };
    setGuardando(true);
    try {
      await saveEncargo({
        ...packed,
        cliente: cliente.trim(),
        telefono: telefono.trim(),
        persona: persona.trim() || worker.nombre,
        diaISO: dia,
        obs: obs.trim(),
        estado,
      });
      setLineas([{ producto: "", cantidad: "", unidad: "ud", hecha: false }]);
      setCliente("");
      setTelefono("");
      setPersona(worker.nombre);
      setObs("");
      showToast(t("enc.saved"), t("enc.savedBy", { name: worker.nombre }));
      setTab("activos");
    } catch (err) {
      ultimoGuardado.current = null;
      showToast(t("enc.failSave"), err instanceof Error ? err.message : "Error", "bg-red-600");
    } finally {
      guardandoRef.current = false;
      setGuardando(false);
    }
  }

  async function marcarEstado(order: EncargoItem, st: EncargoEstado) {
    try {
      await changeOrderStatus(order.id, st);
      if (st === "Entregado") {
        setTab("entregados");
        showToast(t("enc.done"), t("enc.doneDesc", { num: order.numero }));
      }
    } catch (err) {
      showToast(t("enc.failStatus"), err instanceof Error ? err.message : "Error", "bg-red-600");
    }
  }

  function marcarLinea(order: EncargoItem, index: number) {
    void toggleEncargoLinea(order.id, index).catch((err: unknown) => {
      showToast(t("enc.failMark"), err instanceof Error ? err.message : "Error", "bg-red-600");
    });
  }

  async function recuperar(order: EncargoItem) {
    try {
      await restoreEncargo(order.id);
      setTab(order.estado === "Entregado" ? "entregados" : "activos");
      showToast(t("enc.restored"), t("enc.restoredDesc", { num: order.numero }));
    } catch (err) {
      showToast(t("enc.failTrash"), err instanceof Error ? err.message : "Error", "bg-red-600");
    }
  }

  function confirmDelete(order: EncargoItem) {
    openConfirm({
      title: t("enc.delTitle"),
      text: t("enc.delText", { num: order.numero, product: order.producto }),
      yesLabel: t("enc.delYes"),
      onConfirm: () => {
        void deleteEncargo(order.id)
          .then(() => {
            setTab("papelera");
            showToast(t("enc.deleted"), order.numero);
          })
          .catch((err: Error) => showToast(t("enc.failTrash"), err.message, "bg-red-600"));
      },
    });
  }

  function confirmPurge(order: EncargoItem) {
    openConfirm({
      title: t("enc.purgeTitle"),
      text: t("enc.purgeText", { num: order.numero }),
      yesLabel: t("enc.purgeYes"),
      onConfirm: () => {
        void purgeEncargo(order.id)
          .then(() => showToast(t("enc.purged"), order.numero, "bg-red-600"))
          .catch((err: Error) => showToast(t("enc.failTrash"), err.message, "bg-red-600"));
      },
    });
  }

  return (
    <section className="fade-in space-y-5">
      <div className="flex items-center gap-3">
        <span className="text-3xl">📝</span>
        <div>
          <h2 className="text-2xl font-extrabold text-slate-900">{t("enc.title")}</h2>
          <p className="text-sm text-slate-600">{t("enc.subtitle")}</p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-slate-200/80 p-1.5 sm:grid-cols-4">
        <button type="button" onClick={() => setTab("activos")} className={`rounded-xl py-3 text-xs font-extrabold sm:text-sm ${tab === "activos" ? "bg-white shadow-sm" : "text-slate-600"}`}>
          {t("enc.active", { n: nActivos })}
        </button>
        <button type="button" onClick={() => setTab("entregados")} className={`rounded-xl py-3 text-xs font-extrabold sm:text-sm ${tab === "entregados" ? "bg-white text-emerald-800 shadow-sm" : "text-slate-600"}`}>
          {t("enc.delivered", { n: nEntregados })}
        </button>
        <button type="button" onClick={() => setTab("papelera")} className={`rounded-xl py-3 text-xs font-extrabold sm:text-sm ${tab === "papelera" ? "bg-white text-slate-800 shadow-sm" : "text-slate-600"}`}>
          {t("enc.trash", { n: nPapelera })}
        </button>
        <button type="button" onClick={() => setTab("nuevo")} className={`rounded-xl py-3 text-xs font-extrabold sm:text-sm ${tab === "nuevo" ? "bg-brand text-white shadow-sm" : "text-brand"}`}>
          {t("enc.new")}
        </button>
      </div>

      {tab !== "nuevo" ? (
        <div className="space-y-2 rounded-2xl border bg-white p-3">
          <input
            value={busquedaTel}
            onChange={(e) => setBusquedaTel(e.target.value)}
            inputMode="tel"
            placeholder={t("enc.searchTel")}
            className="w-full rounded-xl border-2 border-slate-300 px-3 py-2 font-bold"
          />
          <input value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder={t("enc.search")} className="w-full rounded-xl border-2 border-slate-300 px-3 py-2" />
          <div className="flex flex-wrap gap-2">
            {tab === "activos"
              ? (["Todos", "Pendiente", "Preparado"] as const).map((st) => (
                  <button key={st} type="button" onClick={() => setFiltroEstado(st)} className={`rounded-xl px-3 py-1.5 text-xs font-extrabold ${filtroEstado === st ? "bg-slate-900 text-white" : "bg-slate-100"}`}>
                    {st === "Todos" ? t("common.all") : t(`estado.${st}`)}
                  </button>
                ))
              : null}
            <FiltroFechaEncargos value={filtroFecha} onChange={setFiltroFecha} />
          </div>
          {totalBusqueda ? (
            <p className="rounded-xl bg-brand-light px-3 py-2 text-xs font-extrabold text-brand">{totalBusqueda}</p>
          ) : null}
        </div>
      ) : null}

      {tab === "activos"
        ? activos.map((order) => (
            <article key={order.id} className={`space-y-3 rounded-2xl border-2 bg-white p-4 ${order.estado === "Pendiente" ? "border-amber-200" : "border-sky-200"} ${order.diaISO === todayISO() ? "ring-2 ring-brand/30" : ""}`}>
              <div className="flex justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-lg bg-brand-light px-2 py-0.5 text-sm font-extrabold text-brand">{order.numero}</span>
                    <span className="text-sm font-bold">📅 {order.dia}{order.diaISO === todayISO() ? ` · ${t("enc.today")}` : ""}</span>
                  </div>
                  {edit?.id === order.id ? null : <EncargoChecklist order={order} busqueda={busqueda} onToggle={(index) => marcarLinea(order, index)} />}
                  {order.cliente ? <p className="text-sm font-bold text-slate-700">{t("enc.client")}: {order.cliente}</p> : null}
                  {order.telefono ? (
                    <p className="text-sm font-bold text-slate-700">
                      {t("enc.tel")}:{" "}
                      <a href={`tel:${soloDigitos(order.telefono)}`} className="underline">
                        {order.telefono}
                      </a>
                    </p>
                  ) : null}
                </div>
                <span className={`h-fit rounded-xl border px-3 py-1 text-xs font-extrabold ${getOrderBadgeStyle(order.estado)}`}>{t(`estado.${order.estado}`)}</span>
              </div>
              {order.obs ? <p className="rounded-xl bg-slate-50 p-2 text-sm">{t("enc.obs")}: {order.obs}</p> : null}
              <p className="text-xs text-slate-500">{t("enc.by", { name: order.persona })}</p>
              {edit?.id === order.id ? (
                <EditForm
                  order={order}
                  onCancel={() => setEdit(null)}
                  onSave={(patch) =>
                    void updateEncargo(order.id, patch).then(() => {
                      setEdit(null);
                      if (patch.estado === "Entregado") setTab("entregados");
                      showToast(t("enc.updated"), order.numero);
                    })
                  }
                />
              ) : (
                <div className="grid grid-cols-3 gap-2">
                  {(["Pendiente", "Preparado", "Entregado"] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => void marcarEstado(order, st)}
                      className={`rounded-xl border-2 py-3 text-xs font-extrabold ${order.estado === st ? "bg-slate-900 text-white border-slate-900" : "border-slate-200"}`}
                    >
                      {st === "Entregado" ? t("enc.deliveredBtn") : t(`estado.${st}`)}
                    </button>
                  ))}
                </div>
              )}
              <div className="flex gap-2">
                <button type="button" onClick={() => setEdit(order)} className="rounded-xl bg-slate-100 px-3 py-2 text-xs font-extrabold">
                  {t("common.modify")}
                </button>
                <button type="button" onClick={() => confirmDelete(order)} className="rounded-xl bg-red-50 px-3 py-2 text-xs font-extrabold text-red-700">
                  {t("common.delete")}
                </button>
              </div>
            </article>
          ))
        : null}

      {tab === "activos" && activos.length === 0 ? (
        <p className="rounded-2xl border border-dashed bg-white p-6 text-center text-sm text-slate-500">{t("enc.noActive")}</p>
      ) : null}

      {tab === "entregados"
        ? entregados.map((order) => (
            <article key={order.id} className="space-y-2 rounded-2xl border-2 border-emerald-200 bg-white p-4">
              <div className="flex justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-lg bg-emerald-50 px-2 py-0.5 text-sm font-extrabold text-emerald-800">{order.numero}</span>
                    <span className="text-sm font-bold">📅 {order.dia}</span>
                  </div>
                  <EncargoChecklist order={order} busqueda={busqueda} />
                  {order.cliente ? <p className="text-sm font-bold text-slate-700">{t("enc.client")}: {order.cliente}</p> : null}
                  {order.telefono ? (
                    <p className="text-sm font-bold text-slate-700">
                      {t("enc.tel")}:{" "}
                      <a href={`tel:${soloDigitos(order.telefono)}`} className="underline">
                        {order.telefono}
                      </a>
                    </p>
                  ) : null}
                </div>
                <span className={`h-fit rounded-xl border px-3 py-1 text-xs font-extrabold ${getOrderBadgeStyle("Entregado")}`}>{t("estado.Entregado")}</span>
              </div>
              <p className="text-xs text-slate-500">{t("enc.by", { name: order.persona })}</p>
              <div className="mt-2 flex gap-2">
                <button type="button" onClick={() => void marcarEstado(order, "Pendiente")} className="rounded-xl bg-amber-50 px-3 py-2 text-xs font-bold">
                  {t("enc.backActive")}
                </button>
                <button type="button" onClick={() => confirmDelete(order)} className="rounded-xl bg-red-50 px-3 py-2 text-xs font-extrabold text-red-700">
                  {t("common.delete")}
                </button>
              </div>
            </article>
          ))
        : null}

      {tab === "entregados" && entregados.length === 0 ? (
        <p className="rounded-2xl border border-dashed bg-white p-6 text-center text-sm text-slate-500">
          {nEntregados === 0 ? t("enc.noDelivered") : t("enc.noDeliveredFilter")}
        </p>
      ) : null}

      {tab === "papelera"
        ? papelera.map((order) => (
            <article key={order.id} className="space-y-2 rounded-2xl border-2 border-slate-300 bg-white p-4">
              <div className="flex justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-lg bg-slate-100 px-2 py-0.5 text-sm font-extrabold text-slate-700">{order.numero}</span>
                    <span className="text-sm font-bold">📅 {order.dia}</span>
                  </div>
                  <EncargoChecklist order={order} busqueda={busqueda} />
                  {order.cliente ? <p className="text-sm font-bold text-slate-700">{t("enc.client")}: {order.cliente}</p> : null}
                  {order.telefono ? (
                    <p className="text-sm font-bold text-slate-700">
                      {t("enc.tel")}:{" "}
                      <a href={`tel:${soloDigitos(order.telefono)}`} className="underline">
                        {order.telefono}
                      </a>
                    </p>
                  ) : null}
                </div>
                <span className={`h-fit rounded-xl border px-3 py-1 text-xs font-extrabold ${getOrderBadgeStyle(order.estado)}`}>{t(`estado.${order.estado}`)}</span>
              </div>
              <p className="text-xs text-slate-500">{t("enc.by", { name: order.persona })}</p>
              <div className="mt-2 flex gap-2">
                <button type="button" onClick={() => void recuperar(order)} className="rounded-xl bg-brand px-3 py-2 text-xs font-extrabold text-white">
                  {t("enc.restore")}
                </button>
                <button type="button" onClick={() => confirmPurge(order)} className="rounded-xl bg-red-50 px-3 py-2 text-xs font-extrabold text-red-700">
                  {t("common.delete")}
                </button>
              </div>
            </article>
          ))
        : null}

      {tab === "papelera" && papelera.length === 0 ? (
        <p className="rounded-2xl border border-dashed bg-white p-6 text-center text-sm text-slate-500">{t("enc.noTrash")}</p>
      ) : null}

      {tab === "nuevo" ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
          }}
          className="space-y-4 rounded-2xl border bg-white p-5"
        >
          <div className="rounded-2xl border-2 border-brand-border bg-brand-light px-4 py-3">
            <p className="text-xs font-bold uppercase tracking-wider text-brand">{t("enc.numDay")}</p>
            <p className="text-3xl font-extrabold text-brand">{formatEncargoNumero(siguienteNumero)}</p>
            <p className="text-xs text-slate-600">{t("enc.numHint", { date: formatDateES(dia) })}</p>
          </div>
          <div>
            <label className="mb-1.5 block text-base font-bold">{t("enc.clientName")}</label>
            <input required value={cliente} onChange={(e) => setCliente(e.target.value)} placeholder={t("enc.clientPh")} className="w-full rounded-xl border-2 px-4 py-3 text-lg font-bold" />
          </div>
          <div>
            <label className="mb-1.5 block text-base font-bold">{t("enc.phone")}</label>
            <input
              required
              value={telefono}
              onChange={(e) => setTelefono(e.target.value)}
              type="tel"
              inputMode="tel"
              minLength={9}
              placeholder={t("enc.phonePh")}
              className="w-full rounded-xl border-2 px-4 py-3 text-lg font-bold"
            />
          </div>
          <LineasEncargoEditor lineas={lineas} onChange={setLineas} />
          <input
            type="date"
            required
            value={dia}
            onChange={(e) => setDia(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.preventDefault();
            }}
            className="w-full rounded-xl border-2 px-4 py-3"
          />
          <div>
            <label className="mb-1.5 block text-base font-bold">{t("enc.who")}</label>
            <WorkerPicker inputId="enc-persona" value={persona} onChange={setPersona} />
          </div>
          <input value={obs} onChange={(e) => setObs(e.target.value)} placeholder={t("enc.notes")} className="w-full rounded-xl border-2 px-4 py-3" />
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => setEstado("Pendiente")} className={`rounded-xl border-2 py-3 font-extrabold ${estado === "Pendiente" ? "border-amber-600 bg-amber-50" : ""}`}>
              {t("estado.Pendiente")}
            </button>
            <button type="button" onClick={() => setEstado("Preparado")} className={`rounded-xl border-2 py-3 font-extrabold ${estado === "Preparado" ? "border-sky-700 bg-sky-50" : ""}`}>
              {t("estado.Preparado")}
            </button>
          </div>
          <button
            type="button"
            disabled={guardando}
            onClick={() => void handleSubmit()}
            className="w-full rounded-2xl bg-brand py-4 text-xl font-extrabold text-white disabled:opacity-60"
          >
            {guardando ? t("common.saving") : t("enc.save")}
          </button>
        </form>
      ) : null}
    </section>
  );
}

function EditForm({
  order,
  onCancel,
  onSave,
}: {
  order: EncargoItem;
  onCancel: () => void;
  onSave: (patch: {
    producto: string;
    cantidad: string;
    cliente: string;
    telefono: string;
    persona: string;
    diaISO: string;
    obs: string;
    estado: EncargoEstado;
  }) => void;
}) {
  const [lineas, setLineas] = useState<EncargoLinea[]>(() =>
    parseEncargoLineas(order.producto, order.cantidad, order.hechas),
  );
  const [cliente, setCliente] = useState(order.cliente);
  const [telefono, setTelefono] = useState(order.telefono);
  const [persona, setPersona] = useState(order.persona);
  const [diaISO, setDiaISO] = useState(order.diaISO);
  const [obs, setObs] = useState(order.obs);
  const [estado, setEstado] = useState(order.estado);
  const [aviso, setAviso] = useState("");
  const { t } = useLang();
  return (
    <div className="space-y-2 rounded-xl bg-slate-50 p-3">
      <input required value={cliente} onChange={(e) => setCliente(e.target.value)} placeholder={t("enc.clientStar")} className="w-full rounded-xl border px-3 py-2" />
      <input required value={telefono} onChange={(e) => setTelefono(e.target.value)} type="tel" minLength={9} placeholder={t("enc.phoneStar")} className="w-full rounded-xl border px-3 py-2" />
      <LineasEncargoEditor compact lineas={lineas} onChange={setLineas} />
      <input type="date" value={diaISO} onChange={(e) => setDiaISO(e.target.value)} className="w-full rounded-xl border px-3 py-2" />
      <input value={persona} onChange={(e) => setPersona(e.target.value)} placeholder={t("enc.whoWrote")} className="w-full rounded-xl border px-3 py-2" />
      <input value={obs} onChange={(e) => setObs(e.target.value)} className="w-full rounded-xl border px-3 py-2" />
      <select value={estado} onChange={(e) => setEstado(e.target.value as EncargoEstado)} className="w-full rounded-xl border px-3 py-2">
        <option value="Pendiente">{t("estado.Pendiente")}</option>
        <option value="Preparado">{t("estado.Preparado")}</option>
        <option value="Entregado">{t("estado.Entregado")}</option>
      </select>
      <div className="flex gap-2">
        {aviso ? <p className="text-xs font-bold text-red-700">{aviso}</p> : null}
        <button
          type="button"
          onClick={() => {
            const falta = faltaClienteOTelefono(cliente, telefono, t);
            if (falta) {
              setAviso(falta);
              return;
            }
            onSave({
              ...serializeEncargoLineas(lineas),
              cliente: cliente.trim(),
              telefono: telefono.trim(),
              persona,
              diaISO,
              obs,
              estado,
            });
          }}
          className="rounded-xl bg-brand px-3 py-2 text-xs font-extrabold text-white"
        >
          {t("common.save")}
        </button>
        <button type="button" onClick={onCancel} className="rounded-xl bg-white px-3 py-2 text-xs font-bold">
          {t("common.cancel")}
        </button>
      </div>
    </div>
  );
}
