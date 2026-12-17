"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { InteractiveOsmMap } from "@/components/InteractiveOsmMap";
import { useLocale } from "@/i18n/LocaleProvider";
import {
  getFarm,
  reverseGeocodeLocation,
  searchLocations,
  updateFarmLocation,
  type LocationSearchResult,
} from "@/lib/api";
import {
  DEFAULT_LOCATION,
  LOCATION_CHANGE_EVENT,
  PRESET_LOCATIONS,
  resolveFarmCoordinates,
} from "@/lib/locations";

const DEFAULT_FARM_ID = "farm-demo-1";

export function LocationPickerModal() {
  const { t, locale } = useLocale();
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState({
    name: DEFAULT_LOCATION.name,
    latitude: DEFAULT_LOCATION.latitude,
    longitude: DEFAULT_LOCATION.longitude,
  });
  const [draft, setDraft] = useState(current);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<LocationSearchResult[]>([]);
  const [hasSearched, setHasSearched] = useState(false);
  const [searching, setSearching] = useState(false);
  const [locating, setLocating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const reverseReqId = useRef(0);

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

  useEffect(() => {
    let active = true;
    void getFarm(DEFAULT_FARM_ID)
      .then((farm) => {
        if (!active) return;
        const resolved = resolveFarmCoordinates(farm);
        const next = {
          name: resolved.name,
          latitude: resolved.latitude,
          longitude: resolved.longitude,
        };
        setCurrent(next);
        setDraft(next);
      })
      .catch(() => {
        // Keep default location if farm hasn't loaded yet.
      });
    return () => {
      active = false;
    };
  }, []);

  function openModal() {
    setDraft(current);
    setErrorMsg("");
    setResults([]);
    setHasSearched(false);
    setOpen(true);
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

  async function handleSave() {
    if (saving) return;
    setSaving(true);
    setErrorMsg("");
    try {
      const updated = await updateFarmLocation(DEFAULT_FARM_ID, {
        location: draft.name,
        latitude: draft.latitude,
        longitude: draft.longitude,
      });
      const resolved = resolveFarmCoordinates(updated);
      const next = {
        name: resolved.name,
        latitude: resolved.latitude,
        longitude: resolved.longitude,
      };
      setCurrent(next);
      setDraft(next);
      setOpen(false);
      window.dispatchEvent(new Event(LOCATION_CHANGE_EVENT));
    } catch {
      setErrorMsg(t("location.saveError"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={openModal}
        title={t("location.button")}
        className="inline-flex max-w-44 items-center gap-1.5 border border-[rgba(243,239,230,0.45)] px-2.5 py-1.5 font-[family-name:var(--font-mono)] text-[10px] font-semibold uppercase tracking-wider text-[var(--newsprint)] hover:bg-[rgba(243,239,230,0.12)]"
      >
        <span aria-hidden>⌖</span>
        <span className="truncate">{current.name}</span>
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
                <ul className="max-h-36 divide-y divide-[rgba(22,21,20,0.12)] overflow-y-auto border border-[var(--ink)] bg-[var(--parchment)]">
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

              {errorMsg ? (
                <p role="alert" className="text-xs font-semibold text-[var(--danger)]">
                  {errorMsg}
                </p>
              ) : null}

              <div className="flex flex-wrap justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="btn btn-secondary text-xs"
                >
                  {t("location.close")}
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSave()}
                  className="btn btn-primary text-xs disabled:opacity-50"
                >
                  {saving ? t("location.saving") : t("location.save")}
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
