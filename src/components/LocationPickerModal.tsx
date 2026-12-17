"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { InteractiveOsmMap } from "@/components/InteractiveOsmMap";
import { useLocale } from "@/i18n/LocaleProvider";
import {
  activateFarm,
  createFarm,
  getFarms,
  reverseGeocodeLocation,
  searchLocations,
  updateFarmLocation,
  type FarmSummary,
  type LocationSearchResult,
} from "@/lib/api";
import {
  DEFAULT_LOCATION,
  LOCATION_CHANGE_EVENT,
  PRESET_LOCATIONS,
  resolveFarmCoordinates,
} from "@/lib/locations";

export function LocationPickerModal() {
  const { t, locale } = useLocale();
  const [open, setOpen] = useState(false);
  const [farms, setFarms] = useState<FarmSummary[]>([]);
  const [activeFarmId, setActiveFarmId] = useState("farm-demo-1");
  const [current, setCurrent] = useState({
    name: DEFAULT_LOCATION.name,
    latitude: DEFAULT_LOCATION.latitude,
    longitude: DEFAULT_LOCATION.longitude,
  });
  const [draft, setDraft] = useState(current);
  const [farmNameDraft, setFarmNameDraft] = useState("");
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<LocationSearchResult[]>([]);
  const [hasSearched, setHasSearched] = useState(false);
  const [searching, setSearching] = useState(false);
  const [locating, setLocating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const reverseReqId = useRef(0);

  const syncFarms = useCallback(async () => {
    try {
      const res = await getFarms();
      setFarms(res.farms);
      setActiveFarmId(res.activeFarmId);
      const active =
        res.farms.find((f) => f.id === res.activeFarmId) ?? res.farms[0];
      if (active) {
        const resolved = resolveFarmCoordinates(active);
        const next = {
          name: resolved.name,
          latitude: resolved.latitude,
          longitude: resolved.longitude,
        };
        setCurrent(next);
        setDraft(next);
      }
    } catch {
      // Keep defaults if farms haven't loaded yet.
    }
  }, []);

  useEffect(() => {
    const onLocationChange = () => {
      void syncFarms();
    };
    const timer = window.setTimeout(onLocationChange, 0);
    window.addEventListener(LOCATION_CHANGE_EVENT, onLocationChange);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener(LOCATION_CHANGE_EVENT, onLocationChange);
    };
  }, [syncFarms]);

  const handleMapPick = useCallback((lat: number, lon: number) => {
    const reqId = ++reverseReqId.current;
    const roundedLat = Number(lat.toFixed(4));
    const roundedLon = Number(lon.toFixed(4));
    setErrorMsg("");
    setDraft({
      name: `${roundedLat.toFixed(3)}, ${roundedLon.toFixed(3)}`,
      latitude: roundedLat,
      longitude: roundedLon,
    });
    void reverseGeocodeLocation(roundedLat, roundedLon)
      .then((resolved) => {
        if (reverseReqId.current === reqId) {
          setDraft({
            name: resolved.name,
            latitude: resolved.latitude,
            longitude: resolved.longitude,
          });
        }
      })
      .catch(() => {
        // Keep coordinate label if reverse geocode fails.
      });
  }, []);

  function openModal() {
    setDraft(current);
    setFarmNameDraft("");
    setErrorMsg("");
    setResults([]);
    setHasSearched(false);
    setOpen(true);
    void syncFarms();
  }

  async function handleSearch() {
    const trimmed = query.trim();
    if (trimmed.length < 2 || searching) return;
    setSearching(true);
    setErrorMsg("");
    try {
      const res = await searchLocations(trimmed);
      setResults(res.results);
      setHasSearched(true);
    } catch {
      setErrorMsg(t("location.saveError"));
    } finally {
      setSearching(false);
    }
  }

  function handleUseMyLocation() {
    if (!navigator.geolocation) {
      setErrorMsg(t("location.geoError"));
      return;
    }
    setLocating(true);
    setErrorMsg("");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lon = pos.coords.longitude;
        void reverseGeocodeLocation(lat, lon)
          .then((resolved) => {
            setDraft({
              name: resolved.name,
              latitude: resolved.latitude,
              longitude: resolved.longitude,
            });
          })
          .catch(() => {
            setDraft({
              name: `${lat.toFixed(3)}, ${lon.toFixed(3)}`,
              latitude: Number(lat.toFixed(4)),
              longitude: Number(lon.toFixed(4)),
            });
          })
          .finally(() => {
            setLocating(false);
          });
      },
      () => {
        setLocating(false);
        setErrorMsg(t("location.geoError"));
      },
      { enableHighAccuracy: false, timeout: 8000 },
    );
  }

  async function handleSwitchFarm(farmId: string) {
    if (saving || farmId === activeFarmId) return;
    setSaving(true);
    setErrorMsg("");
    try {
      await activateFarm(farmId);
      await syncFarms();
      setOpen(false);
      window.dispatchEvent(new Event(LOCATION_CHANGE_EVENT));
    } catch {
      setErrorMsg(t("location.saveError"));
    } finally {
      setSaving(false);
    }
  }

  async function handleUpdateCurrent() {
    if (saving) return;
    setSaving(true);
    setErrorMsg("");
    try {
      await updateFarmLocation(activeFarmId, {
        location: draft.name,
        latitude: draft.latitude,
        longitude: draft.longitude,
      });
      await syncFarms();
      setOpen(false);
      window.dispatchEvent(new Event(LOCATION_CHANGE_EVENT));
    } catch {
      setErrorMsg(t("location.saveError"));
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveAsNew() {
    if (saving) return;
    setSaving(true);
    setErrorMsg("");
    const shortLoc = draft.name.split(",")[0]?.trim() || draft.name;
    const finalName = farmNameDraft.trim() || `${shortLoc} Farm`;
    try {
      await createFarm({
        name: finalName,
        location: draft.name,
        latitude: draft.latitude,
        longitude: draft.longitude,
      });
      await syncFarms();
      setFarmNameDraft("");
      setOpen(false);
      window.dispatchEvent(new Event(LOCATION_CHANGE_EVENT));
    } catch {
      setErrorMsg(t("location.saveError"));
    } finally {
      setSaving(false);
    }
  }

  const activeFarm = farms.find((f) => f.id === activeFarmId);

  return (
    <>
      <button
        type="button"
        onClick={openModal}
        title={t("location.button")}
        className="inline-flex max-w-48 items-center gap-1.5 border border-[rgba(243,239,230,0.45)] px-2.5 py-1.5 font-[family-name:var(--font-mono)] text-[10px] font-semibold uppercase tracking-wider text-[var(--newsprint)] hover:bg-[rgba(243,239,230,0.12)]"
      >
        <span aria-hidden>⌖</span>
        <span className="truncate">
          {activeFarm ? `${activeFarm.name} · ${current.name}` : current.name}
        </span>
      </button>

      {open ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[rgba(22,21,20,0.62)] p-4"
          role="dialog"
          aria-modal="true"
          aria-label={t("location.title")}
        >
          <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto border-[1.5px] border-[var(--ink)] bg-[var(--newsprint)] text-[var(--ink)] shadow-[8px_8px_0_var(--ink)]">
            <div className="flex items-start justify-between gap-3 border-b-[1.5px] border-[var(--ink)] bg-[var(--ink-soft)] px-4 py-3 text-[var(--newsprint)]">
              <div>
                <h2 className="display text-xl text-[var(--newsprint)]">
                  {t("location.title")}
                </h2>
                <p className="text-xs text-[rgba(243,239,230,0.78)]">
                  {t("location.blurb")}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="border border-[var(--newsprint)] px-2.5 py-1 font-[family-name:var(--font-mono)] text-[10px] font-bold uppercase tracking-wider text-[var(--newsprint)] hover:bg-[var(--newsprint)] hover:text-[var(--ink)]"
              >
                {t("location.close")}
              </button>
            </div>

            <div className="space-y-4 p-4 sm:p-5">
              {farms.length > 0 ? (
                <div className="space-y-1.5">
                  <p className="font-[family-name:var(--font-mono)] text-[10px] font-bold uppercase tracking-wider text-[var(--soil)]">
                    {t("location.savedFarms")}
                  </p>
                  <div className="grid max-h-36 gap-1.5 overflow-y-auto sm:grid-cols-2">
                    {farms.map((farm) => {
                      const isActive = farm.id === activeFarmId;
                      return (
                        <button
                          key={farm.id}
                          type="button"
                          disabled={saving}
                          onClick={() => void handleSwitchFarm(farm.id)}
                          className={`border px-3 py-2 text-left transition ${
                            isActive
                              ? "border-[var(--ink)] bg-[var(--ink)] text-[var(--newsprint)]"
                              : "border-[rgba(22,21,20,0.22)] bg-[var(--parchment)] text-[var(--ink)] hover:border-[var(--ink)]"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate text-xs font-bold">
                              {farm.name}
                            </span>
                            {isActive ? (
                              <span className="shrink-0 font-[family-name:var(--font-mono)] text-[9px] uppercase tracking-wider opacity-85">
                                {t("location.active")}
                              </span>
                            ) : null}
                          </div>
                          <p
                            className={`mt-0.5 truncate text-[11px] ${
                              isActive
                                ? "text-[rgba(243,239,230,0.78)]"
                                : "text-[var(--muted)]"
                            }`}
                          >
                            ⌖ {farm.location} ·{" "}
                            {t("location.plotsCount", { n: farm.plotCount })}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : null}

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleSearch();
                }}
                className="flex flex-wrap gap-2"
              >
                <input
                  type="text"
                  value={query}
                  maxLength={120}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={t("location.searchPlaceholder")}
                  className="min-w-0 flex-1 border border-[var(--ink)] bg-[var(--parchment)] px-3 py-2 text-sm outline-none focus:border-[var(--leaf)]"
                />
                <button
                  type="submit"
                  disabled={searching || query.trim().length < 2}
                  className="btn btn-primary px-4 py-2 text-xs disabled:opacity-50"
                >
                  {searching ? t("location.searching") : t("location.search")}
                </button>
                <button
                  type="button"
                  disabled={locating}
                  onClick={handleUseMyLocation}
                  className="btn btn-secondary px-3 py-2 text-xs disabled:opacity-50"
                >
                  {locating ? t("location.locating") : t("location.useMyLocation")}
                </button>
              </form>

              {results.length > 0 ? (
                <ul className="max-h-32 divide-y divide-[rgba(22,21,20,0.12)] overflow-y-auto border border-[var(--ink)] bg-[var(--parchment)]">
                  {results.map((item) => (
                    <li key={`${item.latitude}-${item.longitude}-${item.name}`}>
                      <button
                        type="button"
                        onClick={() =>
                          setDraft({
                            name: item.name,
                            latitude: item.latitude,
                            longitude: item.longitude,
                          })
                        }
                        className="w-full px-3 py-2 text-left text-xs hover:bg-[rgba(35,79,50,0.1)]"
                      >
                        <p className="font-bold text-[var(--ink)]">{item.name}</p>
                        <p className="truncate text-[var(--muted)]">{item.fullName}</p>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : hasSearched && !searching ? (
                <p className="text-xs text-[var(--muted)]">{t("location.noResults")}</p>
              ) : null}

              <div className="space-y-1.5">
                <p className="font-[family-name:var(--font-mono)] text-[10px] font-bold uppercase tracking-wider text-[var(--soil)]">
                  {t("location.presets")}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {PRESET_LOCATIONS.map((preset) => {
                    const active =
                      Math.abs(draft.latitude - preset.latitude) < 0.01 &&
                      Math.abs(draft.longitude - preset.longitude) < 0.01;
                    return (
                      <button
                        key={preset.name}
                        type="button"
                        onClick={() =>
                          setDraft({
                            name: preset.name,
                            latitude: preset.latitude,
                            longitude: preset.longitude,
                          })
                        }
                        className={`border px-2.5 py-1 text-xs font-semibold ${
                          active
                            ? "border-[var(--ink)] bg-[var(--ink)] text-[var(--newsprint)]"
                            : "border-[rgba(22,21,20,0.22)] bg-[var(--parchment)] text-[var(--ink)] hover:border-[var(--ink)]"
                        }`}
                      >
                        {locale === "bn" ? preset.nameBn : preset.name}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="overflow-hidden border border-[var(--ink)] bg-[var(--parchment)]">
                  <InteractiveOsmMap
                    latitude={draft.latitude}
                    longitude={draft.longitude}
                    onPick={handleMapPick}
                  />
                </div>
                <p className="font-[family-name:var(--font-mono)] text-[11px] text-[var(--ink)]">
                  {t("location.mapCaption", {
                    name: draft.name,
                    lat: draft.latitude.toFixed(3),
                    lon: draft.longitude.toFixed(3),
                  })}
                </p>
                <p className="text-xs text-[var(--muted)]">{t("location.mapHint")}</p>
              </div>

              <input
                type="text"
                value={farmNameDraft}
                maxLength={120}
                onChange={(e) => setFarmNameDraft(e.target.value)}
                placeholder={t("location.farmNamePlaceholder")}
                className="w-full border border-[var(--ink)] bg-[var(--parchment)] px-3 py-2 text-xs outline-none focus:border-[var(--leaf)]"
              />

              {errorMsg ? (
                <p role="alert" className="text-xs font-semibold text-[var(--danger)]">
                  {errorMsg}
                </p>
              ) : null}

              <div className="flex flex-wrap justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleUpdateCurrent()}
                  className="btn btn-secondary text-xs disabled:opacity-50"
                >
                  {saving ? t("location.saving") : t("location.updateCurrent")}
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSaveAsNew()}
                  className="btn btn-primary text-xs disabled:opacity-50"
                >
                  {saving ? t("location.saving") : t("location.saveAsNew")}
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
