"use client";

import { useEffect, useRef, useState } from "react";
import {
  ExternalLink,
  Globe,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Mail,
  MapPin,
  Phone,
  Search,
  SearchX,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { Monogram } from "@/components/Monogram";
import { MultiSelect } from "@/components/MultiSelect";
import { NriBadge } from "@/components/NriBadge";
import { RegistrationDetailsPanel } from "@/components/RegistrationDetailsPanel";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { authFetch, getBaseHttpUrl } from "@/utils/api";
import { track } from "@/utils/analytics";
import { Facets, Registration, RegistrationPage } from "@/types/professionals";

const PAGE_SIZE = 25;
const SEARCH_DEBOUNCE_MS = 300;
const NO_FACETS: Facets = { states: [], cities: [], profession_types: [] };
const NRI_FILTER_OPTIONS = [
  { value: "high", label: "NRI: high confidence" },
  { value: "medium", label: "NRI: medium or higher" },
  { value: "low", label: "NRI: any signal" },
];
const FOCUS_RING =
  "focus:outline-none focus-visible:ring-2 focus-visible:ring-fj-accent-deep focus-visible:ring-offset-2 focus-visible:ring-offset-fj-bg";
const CONTROL =
  "rounded-xl border border-fj-line bg-white shadow-[0_1px_2px_rgba(18,33,29,0.06),0_10px_24px_-14px_rgba(18,33,29,0.28)]";

async function fetchJson<T>(path: string, failureMessage: string): Promise<T> {
  const baseUrl = await getBaseHttpUrl();
  const response = await authFetch(`${baseUrl}${path}`);
  if (response.status === 429) {
    throw new Error("Too many requests. Please wait a moment and try again.");
  }
  if (!response.ok) throw new Error(failureMessage);
  return response.json();
}

interface FilterSelectProps {
  label: string;
  allLabel: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
}

function FilterSelect({ label, allLabel, value, options, onChange }: FilterSelectProps) {
  return (
    <div className="relative">
      <select
        aria-label={label}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className={`h-[52px] w-full appearance-none pl-4 pr-11 text-[15px] text-fj-ink ${CONTROL} ${FOCUS_RING}`}
      >
        <option value="">{allLabel}</option>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      <ChevronDown
        className="pointer-events-none absolute right-4 top-1/2 h-5 w-5 -translate-y-1/2 text-fj-muted"
        aria-hidden="true"
      />
    </div>
  );
}

function SkeletonRows() {
  return (
    <>
      {Array.from({ length: 6 }).map((_, index) => (
        <TableRow key={index} className="block border-fj-line md:table-row">
          <TableCell className="block px-5 py-4 md:table-cell" colSpan={6}>
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 animate-pulse rounded-xl bg-fj-wash motion-reduce:animate-none" />
              <div className="space-y-2">
                <div className="h-3.5 w-56 animate-pulse rounded bg-fj-wash motion-reduce:animate-none" />
                <div className="h-3 w-32 animate-pulse rounded bg-fj-wash motion-reduce:animate-none" />
              </div>
            </div>
          </TableCell>
        </TableRow>
      ))}
    </>
  );
}

export function ProfessionalDirectory() {
  const [facets, setFacets] = useState<Facets>(NO_FACETS);
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [stateFilter, setStateFilter] = useState<string[]>([]);
  const [cityFilter, setCityFilter] = useState<string[]>([]);
  const [nriFilter, setNriFilter] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [data, setData] = useState<RegistrationPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  const [selected, setSelected] = useState<Registration | null>(null);

  useEffect(() => {
    const params = new URLSearchParams();
    stateFilter.forEach((name) => params.append("state", name));
    fetchJson<Facets>(`/api/registrations/facets?${params.toString()}`, "")
      .then((loaded) => {
        setFacets(loaded);
        setCityFilter((current) => {
          const stillValid = current.filter((name) => loaded.cities.includes(name));
          return stillValid.length === current.length ? current : stillValid;
        });
      })
      .catch(() => setFacets(NO_FACETS));
  }, [stateFilter]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const searchSeen = useRef(false);
  useEffect(() => {
    if (!searchSeen.current) {
      searchSeen.current = true;
      return;
    }
    const filtersUsed = [
      stateFilter.length > 0 && "state",
      cityFilter.length > 0 && "city",
      nriFilter && "nri",
    ].filter(Boolean);
    if (!search && filtersUsed.length === 0) return;
    track("professionals_searched", { has_query: search.length > 0, filters_used: filtersUsed.join(",") });
  }, [search, stateFilter, cityFilter, nriFilter]);

  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams({ page: String(page), page_size: String(PAGE_SIZE) });
    if (search) params.set("q", search);
    stateFilter.forEach((name) => params.append("state", name));
    cityFilter.forEach((name) => params.append("city", name));
    if (nriFilter) params.set("nri", nriFilter);
    setLoading(true);
    setError(null);
    fetchJson<RegistrationPage>(
      `/api/registrations?${params.toString()}`,
      "Could not load professionals. Please try again."
    )
      .then((result) => {
        if (!cancelled) setData(result);
      })
      .catch((err: Error) => {
        if (!cancelled) setError(err.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [search, stateFilter, cityFilter, nriFilter, page, reloadToken]);

  const total = data?.total ?? 0;
  const firstShown = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const lastShown = Math.min(page * PAGE_SIZE, total);
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const hasNextPage = page * PAGE_SIZE < total;

  const appliedFilters: { key: string; label: string; kind: string; clear: () => void }[] = [
    ...stateFilter.map((name) => ({
      key: `state:${name}`,
      label: name,
      kind: "state",
      clear: () => setStateFilter((current) => current.filter((item) => item !== name)),
    })),
    ...cityFilter.map((name) => ({
      key: `city:${name}`,
      label: name,
      kind: "city",
      clear: () => setCityFilter((current) => current.filter((item) => item !== name)),
    })),
    ...(nriFilter
      ? [
          {
            key: `nri:${nriFilter}`,
            label: NRI_FILTER_OPTIONS.find((option) => option.value === nriFilter)?.label ?? nriFilter,
            kind: "NRI",
            clear: () => setNriFilter(""),
          },
        ]
      : []),
  ];
  const activeFilterCount = appliedFilters.length;

  const clearEverything = () => {
    setSearchInput("");
    setSearch("");
    setStateFilter([]);
    setCityFilter([]);
    setNriFilter("");
    setPage(1);
  };

  return (
    <div className="min-h-screen bg-fj-bg text-fj-ink">
      <section>
        <div className="mx-auto max-w-[1280px] px-4 pt-6 sm:px-7">
          <h1 className="text-[30px] font-bold leading-tight tracking-[-0.035em] text-fj-ink">Find a registered financial professional</h1>

          <div className="mt-6 flex items-stretch gap-3">
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute left-5 top-1/2 h-5 w-5 -translate-y-1/2 text-fj-muted"
                aria-hidden="true"
              />
              <input
                type="search"
                aria-label="Search"
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                placeholder="Search by name, registration number, city, state, or source..."
                className={`h-14 w-full pl-14 pr-12 text-base text-fj-ink placeholder:text-fj-muted text-ellipsis ${CONTROL} ${FOCUS_RING} [&::-webkit-search-cancel-button]:hidden`}
              />
              {searchInput && (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => setSearchInput("")}
                  className="absolute right-3 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-fj-muted hover:bg-fj-wash hover:text-fj-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-fj-accent-deep"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => setFiltersOpen((open) => !open)}
              aria-expanded={filtersOpen}
              aria-controls="directory-filters"
              className={`inline-flex h-14 items-center gap-2 px-4 text-[15px] font-medium text-fj-ink hover:bg-fj-bg sm:px-5 ${CONTROL} ${FOCUS_RING} ${
                filtersOpen || activeFilterCount > 0 ? "border-fj-accent-deep" : ""
              }`}
            >
              <SlidersHorizontal
                className={`h-5 w-5 ${activeFilterCount > 0 ? "text-fj-accent-deep" : "text-fj-muted"}`}
                aria-hidden="true"
              />
              <span className="sr-only sm:not-sr-only">
                {activeFilterCount > 0 ? `Filters (${activeFilterCount})` : "Filters"}
              </span>
            </button>
          </div>

          {filtersOpen && (
            <div id="directory-filters" className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
              <MultiSelect
                label="State"
                noun="states"
                allLabel="All states"
                options={facets.states}
                value={stateFilter}
                onChange={(value) => {
                  setStateFilter(value);
                  setPage(1);
                }}
                triggerClassName={`${CONTROL} ${FOCUS_RING}`}
              />
              <MultiSelect
                label="City"
                noun="cities"
                allLabel="All cities"
                options={facets.cities}
                value={cityFilter}
                onChange={(value) => {
                  setCityFilter(value);
                  setPage(1);
                }}
                triggerClassName={`${CONTROL} ${FOCUS_RING}`}
              />
              <FilterSelect
                label="NRI signals"
                allLabel="Any NRI signal status"
                value={nriFilter}
                options={NRI_FILTER_OPTIONS}
                onChange={(value) => {
                  setNriFilter(value);
                  setPage(1);
                }}
              />
            </div>
          )}

          {appliedFilters.length > 0 && (
            <ul className="mt-4 flex flex-wrap gap-2" aria-label="Applied filters">
              {appliedFilters.map((filter) => (
                <li key={filter.key}>
                  <button
                    type="button"
                    onClick={() => {
                      filter.clear();
                      setPage(1);
                    }}
                    aria-label={`Remove ${filter.label} ${filter.kind} filter`}
                    className="inline-flex items-center gap-1.5 rounded-full border border-fj-line bg-white py-1 pl-3 pr-2 text-sm font-medium text-fj-accent-deep hover:bg-fj-bg focus:outline-none focus-visible:ring-2 focus-visible:ring-fj-accent-deep"
                  >
                    {filter.label}
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <main className="mx-auto max-w-[1280px] px-4 pb-24 pt-6 sm:px-7">
        {error && (
          <div
            role="alert"
            className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800"
          >
            <span>{error}</span>
            <button
              type="button"
              onClick={() => setReloadToken((token) => token + 1)}
              className="rounded-lg border border-red-300 bg-white px-3 py-1.5 font-medium text-red-800 hover:bg-red-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500"
            >
              Retry
            </button>
          </div>
        )}

        <p className="mb-3 min-h-5 text-sm text-fj-muted" aria-live="polite">
          {total > 0 ? `Showing ${firstShown}–${lastShown} of ${total.toLocaleString()}` : ""}
        </p>

        <div className="overflow-hidden rounded-2xl border border-fj-line bg-white shadow-[0_1px_2px_rgba(18,33,29,0.04)]">
          <Table className="block md:table md:table-auto">
            <TableHeader className="hidden border-b border-fj-line bg-fj-bg md:table-header-group">
              <TableRow className="hover:bg-transparent">
                <TableHead className="h-11 px-5 text-xs font-semibold text-fj-muted">Name</TableHead>
                <TableHead className="h-11 px-4 text-xs font-semibold text-fj-muted">Location</TableHead>
                <TableHead className="h-11 px-4 text-xs font-semibold text-fj-muted">Contact</TableHead>
                <TableHead className="h-11 px-4 text-xs font-semibold text-fj-muted">NRI</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody className={`block md:table-row-group transition-opacity ${loading && data ? "opacity-60" : ""}`}>
              {loading && !data && <SkeletonRows />}
              {data?.items.map((registration) => (
                <TableRow
                  key={registration.id}
                  onClick={(event) => {
                    if ((event.target as HTMLElement).closest("a, button")) return;
                    setSelected(registration);
                  }}
                  className="group/row block cursor-pointer border-fj-line px-5 py-4 transition-colors hover:bg-fj-wash md:table-row md:px-0 md:py-0"
                >
                  <TableCell className="block p-0 md:table-cell md:px-5 md:py-4">
                    {registration.listing_only ? (
                      <div className="flex items-center gap-3" data-testid="listing-only">
                        <Monogram name="Google listing" />
                        <div className="min-w-0">
                          <a
                            href={registration.source_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 rounded text-[15px] font-semibold text-fj-accent-deep hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-fj-accent-deep"
                          >
                            View on Google Maps
                            <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          </a>
                          <p className="flex flex-wrap items-center gap-x-2 text-xs text-fj-muted">
                            <span className="rounded-full border border-fj-amber/40 bg-fj-amber/10 px-2 py-0.5 font-semibold text-[#7A5A12]">
                              Unverified
                            </span>
                            <span>No further details found</span>
                          </p>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-center gap-3">
                        <Monogram name={registration.name} />
                        <div className="min-w-0">
                          <button
                            type="button"
                            onClick={() => setSelected(registration)}
                            aria-label={`View details for ${registration.name}`}
                            className="group inline-flex max-w-full items-center gap-1 rounded text-left text-[15px] font-semibold text-fj-ink hover:text-fj-accent-deep group-hover/row:text-fj-accent-deep group-hover/row:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-fj-accent-deep"
                          >
                            <span className="break-words">{registration.name}</span>
                            <ChevronRight
                              className="h-4 w-4 shrink-0 text-fj-mist transition-transform group-hover/row:translate-x-0.5 group-hover/row:text-fj-accent-deep"
                              aria-hidden="true"
                            />
                          </button>
                          <p className="flex flex-wrap items-center gap-x-2 text-xs text-fj-muted">
                            <span>{registration.firm_name ?? (registration.kind === "firm" ? "Firm" : "Individual")}</span>
                            {registration.verification === "unverified" && (
                              <span className="rounded-full border border-fj-amber/40 bg-fj-amber/10 px-2 py-0.5 font-semibold text-[#7A5A12]">
                                Unverified
                              </span>
                            )}
                          </p>
                        </div>
                      </div>
                    )}
                  </TableCell>
                  <TableCell className="block p-0 pt-2 md:table-cell md:px-4 md:py-4">
                    {registration.city || registration.state ? (
                      <span className="inline-flex items-start gap-1.5 text-sm">
                        <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-fj-muted" aria-hidden="true" />
                        {[registration.city, registration.state].filter(Boolean).join(", ")}
                      </span>
                    ) : (
                      <span className="text-sm text-fj-muted">—</span>
                    )}
                  </TableCell>
                  <TableCell className="block p-0 pt-2 md:table-cell md:px-4 md:py-4">
                    <div className="flex flex-col gap-1 text-sm">
                      {registration.email && (
                        <a
                          href={`mailto:${registration.email}`}
                          className="inline-flex max-w-[240px] items-center gap-1.5 rounded text-fj-accent-deep hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-fj-accent-deep"
                        >
                          <Mail className="h-4 w-4 shrink-0" aria-hidden="true" />
                          <span className="truncate">{registration.email}</span>
                        </a>
                      )}
                      {registration.phone && (
                        <a
                          href={`tel:${registration.phone.replace(/[^\d+]/g, "")}`}
                          className="inline-flex items-center gap-1.5 rounded tabular-nums text-fj-ink hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-fj-accent-deep"
                        >
                          <Phone className="h-4 w-4 shrink-0 text-fj-muted" aria-hidden="true" />
                          {registration.phone}
                        </a>
                      )}
                      {registration.website && (
                        <a
                          href={registration.website}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex max-w-[240px] items-center gap-1.5 rounded text-fj-accent-deep hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-fj-accent-deep"
                        >
                          <Globe className="h-4 w-4 shrink-0" aria-hidden="true" />
                          <span className="truncate">{registration.website.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "")}</span>
                        </a>
                      )}
                      {!registration.email && !registration.phone && !registration.website && (
                        <span className="text-fj-muted">—</span>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="block p-0 pt-2 md:table-cell md:px-4 md:py-4">
                    {registration.nri ? (
                      <NriBadge
                        nri={registration.nri}
                        name={registration.name}
                        onClick={() => setSelected(registration)}
                      />
                    ) : (
                      <span className="text-sm text-fj-muted">—</span>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>

          {!loading && !error && data && data.items.length === 0 && (
            <div className="flex flex-col items-center px-6 py-16 text-center">
              <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-fj-wash text-fj-accent-deep">
                <SearchX className="h-6 w-6" aria-hidden="true" />
              </span>
              <p className="mt-4 text-base font-semibold text-fj-ink">No professionals match your filters.</p>
              <p className="mt-1 max-w-sm text-sm text-fj-muted">
                Check the spelling, try fewer words, or remove a filter.
              </p>
              <button
                type="button"
                onClick={clearEverything}
                className="mt-5 rounded-xl bg-fj-accent px-4 py-2.5 text-sm font-semibold text-white hover:bg-fj-accent-deep focus:outline-none focus-visible:ring-2 focus-visible:ring-fj-accent-deep focus-visible:ring-offset-2"
              >
                Clear search and filters
              </button>
            </div>
          )}
        </div>

        <nav className="mt-5 flex items-center justify-between" aria-label="Pagination">
          <span className="text-sm text-fj-muted">{total > 0 ? `Page ${page} of ${pageCount}` : ""}</span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={page <= 1 || loading}
              onClick={() => setPage(page - 1)}
              className="inline-flex h-10 items-center gap-1 rounded-xl border border-fj-line bg-white pl-3 pr-4 text-sm font-medium text-fj-ink hover:bg-fj-bg focus:outline-none focus-visible:ring-2 focus-visible:ring-fj-accent-deep disabled:cursor-not-allowed disabled:opacity-45"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              Previous
            </button>
            <button
              type="button"
              disabled={!hasNextPage || loading}
              onClick={() => setPage(page + 1)}
              className="inline-flex h-10 items-center gap-1 rounded-xl border border-fj-line bg-white pl-4 pr-3 text-sm font-medium text-fj-ink hover:bg-fj-bg focus:outline-none focus-visible:ring-2 focus-visible:ring-fj-accent-deep disabled:cursor-not-allowed disabled:opacity-45"
            >
              Next
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </nav>
      </main>

      <RegistrationDetailsPanel registration={selected} onClose={() => setSelected(null)} />
    </div>
  );
}
