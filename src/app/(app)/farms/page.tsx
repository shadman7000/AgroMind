"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ApiPageState } from "@/components/ApiPageState";
import { InteractiveOsmMap } from "@/components/InteractiveOsmMap";
import { PageEnter } from "@/components/PageEnter";
import { useLocale } from "@/i18n/LocaleProvider";
import {
  activateFarm,
  createFarm,
  deleteFarm,
  getFarms,
  reverseGeocodeLocation,
  searchLocations,
  type LocationSearchResult,
} from "@/lib/api";
import {
  DEFAULT_LOCATION,
  LOCATION_CHANGE_EVENT,
  PRESET_LOCATIONS,
  resolveFarmCoordinates,
} from "@/lib/locations";
import { useApiResource } from "@/lib/useApiResource";

export default function FarmsPage() {
  const { t, locale } = useLocale();
  const resource = useApiResource(getFarms);
  const { retry } = resource;

  const [farmName, setFarmName] = useState("");
  const [crop, setCrop] = useState("Mixed crops");
  const [draftLoc, setDraftLoc] = useState({
    name: DEFAULT_LOCATION.name,
    latitude: DEFAULT_LOCATION.latitude,
    longitude: DEFAULT_LOCATION.longitude,
  });
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<LocationSearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [locating, setLocating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState("");
  const reverseReqId = useRef(0);

  useEffect(() => {
    const onLocationChange = () => retry();
    window.addEventListener(LOCATION_CHANGE_EVENT, onLocationChange);
    return () =>
      window.removeEventListener(LOCATION_CHANGE_EVENT, onLocationChange);
  }, [retry]);

  const handleMapPick = useCallback((lat: number, lon: number) => {
    const reqId = ++reverseReqId.current;
    const roundedLat = Number(lat.toFixed(4));
    const roundedLon = Number(lon.toFixed(4));
    setDraftLoc({
      name: `${roundedLat.toFixed(3)}, ${roundedLon.toFixed(3)}`,
      latitude: roundedLat,
      longitude: roundedLon,
    });
    void reverseGeocodeLocation(roundedLat, roundedLon)
      .then((resolved) => {
        if (reverseReqId.current === reqId) {
          setDraftLoc({
            name: resolved.name,
            latitude: resolved.latitude,
            longitude: resolved.longitude,
          });
        }
      })
      .catch(() => {
        // Keep coordinate label if reverse lookup fails.
      });
  }, []);

  async function handleSearch() {
    const trimmed = query.trim();
    if (trimmed.length < 2 || searching) return;
    setSearching(true);
    setActionError("");
    try {
      const res = await searchLocations(trimmed);
      setResults(res.results);
    } catch {
      setActionError(t("farms.error"));
    } finally {
      setSearching(false);
    }
  }

  function handleUseGps() {
    if (!navigator.geolocation) {
      setActionError(t("location.geoError"));
      return;
    }
    setLocating(true);
    setActionError("");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lon = pos.coords.longitude;
        void reverseGeocodeLocation(lat, lon)
          .then((resolved) => {
            setDraftLoc({
              name: resolved.name,
              latitude: resolved.latitude,
              longitude: resolved.longitude,
            });
          })
          .catch(() => {
            setDraftLoc({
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
        setActionError(t("location.geoError"));
      },
      { enableHighAccuracy: false, timeout: 8000 },
    );
  }

  async function handleCreateFarm(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    const shortLoc = draftLoc.name.split(",")[0]?.trim() || draftLoc.name;
    const finalName = farmName.trim() || `${shortLoc} Farm`;
    setBusy(true);
    setActionError("");
    try {
      await createFarm({
        name: finalName,
        location: draftLoc.name,
        latitude: draftLoc.latitude,
        longitude: draftLoc.longitude,
        crop: crop.trim() || "Mixed crops",
      });
      setFarmName("");
      setResults([]);
      setQuery("");
      retry();
      window.dispatchEvent(new Event(LOCATION_CHANGE_EVENT));
    } catch {
      setActionError(t("farms.error"));
    } finally {
      setBusy(false);
    }
  }

  async function handleSwitch(farmId: string) {
    if (busy) return;
    setBusy(true);
    setActionError("");
    try {
      await activateFarm(farmId);
      retry();
      window.dispatchEvent(new Event(LOCATION_CHANGE_EVENT));
    } catch {
      setActionError(t("farms.error"));
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(farmId: string, name: string) {
    if (busy) return;
    if (!window.confirm(t("farms.deleteConfirm", { name }))) return;
    setBusy(true);
    setActionError("");
    try {
      await deleteFarm(farmId);
      retry();
      window.dispatchEvent(new Event(LOCATION_CHANGE_EVENT));
    } catch {
      setActionError(t("farms.error"));
    } finally {
      setBusy(false);
    }
  }

  if (resource.loading || resource.error || !resource.data) {
    return (
      <ApiPageState
        loading={resource.loading}
        loadingText={t("api.loading")}
        errorText={t("api.error")}
        retryText={t("api.retry")}
        onRetry={resource.retry}
      />
    );
  }

  const { farms, activeFarmId } = resource.data;
  const canDelete = farms.length > 1;

  return (
    <PageEnter>
      <section className="space-y-8">
        <div className="space-y-3">
          <p className="text-sm font-semibold uppercase tracking-[0.14em] text-[var(--soil)]">
            {t("farms.eyebrow")}
          </p>
          <h1 className="display text-3xl text-[var(--leaf-deep)] sm:text-4xl">
            {t("farms.title")}
          </h1>
          <p className="max-w-2xl text-[var(--muted)]">{t("farms.blurb")}</p>
        </div>

        {actionError ? (
          <p role="alert" className="text-sm font-semibold text-[var(--danger)]">
            {actionError}
          </p>
        ) : null}

        <div className="grid gap-6 lg:grid-cols-[1.05fr_0.95fr]">
          <div className="space-y-4">
            <h2 className="display text-2xl text-[var(--ink)]">
              {t("farms.listTitle")} ({farms.length})
            </h2>
            <div className="grid gap-3">
              {farms.map((farm) => {
                const isActive = farm.id === activeFarmId;
                const coords = resolveFarmCoordinates(farm);
                return (
                  <article
                    key={farm.id}
                    className={`panel space-y-3 p-4 sm:p-5 ${
                      isActive ? "!border-[var(--leaf)] bg-[rgba(35,79,50,0.05)]" : ""
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="display text-xl text-[var(--ink)]">
                            {farm.name}
                          </h3>
                          {isActive ? (
                            <span className="border border-[var(--leaf)] bg-[var(--leaf)] px-2 py-0.5 font-[family-name:var(--font-mono)] text-[10px] font-bold uppercase tracking-wider text-white">
                              {t("location.active")}
                            </span>
                          ) : null}
                        </div>
                        <p className="mt-1 text-sm font-semibold text-[var(--soil-deep)]">
                          ⌖ {farm.location}{" "}
                          <span className="font-[family-name:var(--font-mono)] text-xs text-[var(--muted)]">
                            ({coords.latitude.toFixed(3)}, {coords.longitude.toFixed(3)})
                          </span>
                        </p>
                        <p className="mt-1 text-xs text-[var(--muted)]">
                          {farm.crop} · {t("location.plotsCount", { n: farm.plotCount })}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2 pt-1">
                      {!isActive ? (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleSwitch(farm.id)}
                          className="btn btn-primary text-xs disabled:opacity-50"
                        >
                          {t("farms.switch")}
                        </button>
                      ) : null}
                      <Link
                        href="/field"
                        onClick={
                          !isActive
                            ? () => void handleSwitch(farm.id)
                            : undefined
                        }
                        className="btn btn-secondary text-xs"
                      >
                        {t("farms.openPlots")}
                      </Link>
                      <Link
                        href="/weather"
                        onClick={
                          !isActive
                            ? () => void handleSwitch(farm.id)
                            : undefined
                        }
                        className="btn btn-secondary text-xs"
                      >
                        {t("farms.openWeather")}
                      </Link>
                      {canDelete ? (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleDelete(farm.id, farm.name)}
                          className="btn btn-reject text-xs disabled:opacity-50"
                        >
                          {t("farms.delete")}
                        </button>
                      ) : null}
                    </div>
                  </article>
                );
              })}
            </div>
          </div>

          <form
            onSubmit={(e) => void handleCreateFarm(e)}
            className="panel space-y-4 p-4 sm:p-6"
          >
            <h2 className="display text-2xl text-[var(--ink)]">
              {t("farms.addTitle")}
            </h2>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block space-y-1 text-xs font-semibold text-[var(--ink)]">
                <span>{t("farms.nameLabel")}</span>
                <input
                  type="text"
                  value={farmName}
                  maxLength={120}
                  onChange={(e) => setFarmName(e.target.value)}
                  placeholder={t("location.farmNamePlaceholder")}
                  className="w-full border border-[var(--ink)] bg-[var(--parchment)] px-3 py-2 text-sm font-bold outline-none focus:border-[var(--leaf)]"
                />
              </label>
              <label className="block space-y-1 text-xs font-semibold text-[var(--ink)]">
                <span>{t("farms.cropLabel")}</span>
                <input
                  type="text"
                  value={crop}
                  maxLength={120}
                  onChange={(e) => setCrop(e.target.value)}
                  className="w-full border border-[var(--ink)] bg-[var(--parchment)] px-3 py-2 text-sm font-bold outline-none focus:border-[var(--leaf)]"
                />
              </label>
            </div>

            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                value={query}
                maxLength={120}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t("location.searchPlaceholder")}
                className="min-w-0 flex-1 border border-[var(--ink)] bg-[var(--parchment)] px-3 py-2 text-sm outline-none focus:border-[var(--leaf)]"
              />
              <button
                type="button"
                disabled={searching || query.trim().length < 2}
                onClick={() => void handleSearch()}
                className="btn btn-secondary px-3 py-2 text-xs disabled:opacity-50"
              >
                {searching ? t("location.searching") : t("location.search")}
              </button>
              <button
                type="button"
                disabled={locating}
                onClick={handleUseGps}
                className="btn btn-secondary px-3 py-2 text-xs disabled:opacity-50"
              >
                {locating ? t("location.locating") : t("location.useMyLocation")}
              </button>
            </div>

            {results.length > 0 ? (
              <ul className="max-h-32 divide-y divide-[rgba(22,21,20,0.12)] overflow-y-auto border border-[var(--ink)] bg-[var(--parchment)]">
                {results.map((item) => (
                  <li key={`${item.latitude}-${item.longitude}-${item.name}`}>
                    <button
                      type="button"
                      onClick={() =>
                        setDraftLoc({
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
            ) : null}

            <div className="flex flex-wrap gap-1.5">
              {PRESET_LOCATIONS.map((preset) => (
                <button
                  key={preset.name}
                  type="button"
                  onClick={() =>
                    setDraftLoc({
                      name: preset.name,
                      latitude: preset.latitude,
                      longitude: preset.longitude,
                    })
                  }
                  className="border border-[rgba(22,21,20,0.22)] bg-[var(--parchment)] px-2.5 py-1 text-xs font-semibold text-[var(--ink)] hover:border-[var(--ink)]"
                >
                  {locale === "bn" ? preset.nameBn : preset.name}
                </button>
              ))}
            </div>

            <div className="space-y-1.5">
              <div className="overflow-hidden border border-[var(--ink)] bg-[var(--parchment)]">
                <InteractiveOsmMap
                  latitude={draftLoc.latitude}
                  longitude={draftLoc.longitude}
                  onPick={handleMapPick}
                />
              </div>
              <p className="font-[family-name:var(--font-mono)] text-[11px] text-[var(--ink)]">
                {t("location.mapCaption", {
                  name: draftLoc.name,
                  lat: draftLoc.latitude.toFixed(3),
                  lon: draftLoc.longitude.toFixed(3),
                })}
              </p>
              <p className="text-xs text-[var(--muted)]">{t("location.mapHint")}</p>
            </div>

            <button
              type="submit"
              disabled={busy}
              className="btn btn-primary w-full disabled:opacity-50"
            >
              {busy ? t("farms.creating") : t("farms.createButton")}
            </button>
          </form>
        </div>
      </section>
    </PageEnter>
  );
}
