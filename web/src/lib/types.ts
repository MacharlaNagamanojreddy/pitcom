export interface Meta {
  year: number;
  round: number;
  kind: string;
  race: boolean;
  gap_unit: "tenths" | "ms";
  segments: { name: string; start: number; end: number }[];
  event: string;
  country: string;
  location: string;
  date: string;
  total_laps: number;
  lap_length_m: number;
  hz: number;
  t0: number;
  n: number;
  finish_t: number | null;
}

export interface Driver {
  name: string;
  first: string;
  last: string;
  team: string;
  number: string;
  color: string;
  grid: number | null;
  result: number | null;
  classified: string;
  status: string;
  points: number;
}

export interface Samples {
  x: number[];
  y: number[];
  speed: number[];
  lap: number[];
  pit: number[];
  pos: number[];
  gap: (number | null)[];
}

export interface Lap {
  lap: number;
  start_t: number | null;
  end_t: number | null;
  time_ms: number | null;
  s1_ms: number | null;
  s2_ms: number | null;
  s3_ms: number | null;
  compound: string | null;
  tyre_life: number | null;
  stint: number | null;
  pit_in: boolean;
  pit_out: boolean;
  pos: number | null;
  track_status: string;
  pb: boolean;
}

export interface RaceEvent {
  t: number;
  lap: number | null;
  kind: string;
  text: string;
  drivers: string[];
  priority: number;
}

export interface SessionData {
  meta: Meta;
  track: { x: number[]; y: number[]; corners: { n: string; x: number; y: number; d: number }[] };
  drivers: Record<string, Driver>;
  samples: Record<string, Samples>;
  laps: Record<string, Lap[]>;
  finish_t: Record<string, number>;
  retire_t: Record<string, number>;
  track_status: { status: string; start: number; end: number | null; message: string }[];
  race_control: { t: number; category: string; message: string; flag: string; driver: string; lap: number | null }[];
  weather: { t: number; air: number; track: number; humidity: number; rain: boolean; wind: number }[];
  events: RaceEvent[];
}

export interface LibraryItem {
  slug: string;
  year: number;
  round: number;
  event: string;
  kind: string;
  country: string;
  date: string;
  race: boolean;
  winner: string | null;
  size_mb: number;
  location?: string;
  laps?: number;
  length_m?: number;
  podium?: { code: string; name: string; team: string; color: string }[];
  track?: { x: number[]; y: number[] };
}

export interface SeasonEvent {
  round: number;
  event: string;
  country: string;
  location: string;
  date: string | null;
  circuit?: string | null;
  length_m?: number | null;
  winner?: { first: string; last: string; team: string } | null;
  track?: { x: number[]; y: number[] } | null;
  sessions: { code: string; name: string; done: boolean; date: string | null; slug: string; ready: boolean }[];
}

export interface Job {
  slug: string;
  state: "missing" | "loading" | "processing" | "ready" | "error";
  message: string;
  error: string | null;
}

export interface Strategy {
  start: string;
  stops: { lap: number; compound: string }[];
}

export interface SimResult {
  driver: string;
  strategy: Strategy;
  baseline: Strategy;
  delta_s: number;
  cumulative_delta: number[];
  legal: boolean;
  actual_position?: number;
  projected_position?: number;
  projected_order?: string[];
  ahead?: { driver: string; gap_s: number } | null;
  behind?: { driver: string; gap_s: number } | null;
}

export interface StrategyInfo {
  driver: string;
  actual: Strategy;
  model: { compound_base_s: Record<string, number>; deg_s_per_lap: Record<string, number>; fuel_s_per_lap: number; pit_loss_s: number; fit_error_s: number; laps_seen: Record<string, number> };
  baseline: SimResult;
  best: { strategy: Strategy; delta_s: number }[];
}

export interface GhostData {
  a: { driver: string; lap: number; time_ms: number | null; compound: string | null; tyre_life: number | null };
  b: { driver: string; lap: number; time_ms: number | null; compound: string | null; tyre_life: number | null };
  length_m: number;
  distance: number[];
  time_a: number[];
  time_b: number[];
  delta: number[];
  speed_a: number[];
  speed_b: number[];
  throttle_a: number[];
  throttle_b: number[];
  brake_a: number[];
  brake_b: number[];
  gear_a: number[];
  gear_b: number[];
  x_a: number[];
  y_a: number[];
  x_b: number[];
  y_b: number[];
  mini_sectors: { from_m: number; to_m: number; a_s: number; b_s: number; faster: string }[];
  corners: { name: string; at_m: number; gain: number; min_a: number; min_b: number; brake_a: number | null; brake_b: number | null }[];
}

export interface Telemetry {
  t: number[];
  speed: number[];
  throttle: number[];
  rpm: number[];
  gear: number[];
  drs: number[];
  brake: number[];
}

export interface DriverStanding { pos: number; points: number; wins: number; code: string; number: string; first: string; last: string; team: string; podiums?: number; poles?: number }
export interface TeamStanding { pos: number; points: number; wins: number; team: string }
export interface Standings { drivers: DriverStanding[]; constructors: TeamStanding[] }

export interface HomeEvent extends SeasonEvent {
  year: number;
  total_rounds?: number;
  slug?: string;
}

export interface HomeData {
  year: number;
  now: string;
  next: HomeEvent | null;
  last: HomeEvent | null;
  season_over: boolean;
  rounds: number;
  rounds_done: number;
  standings: Standings;
  standings_year: number;
  library: LibraryItem[];
}

export interface Moment { t: number; lap: number | null; kind: string; title: string; drivers: string[]; score: number }

export interface StintPace { driver: string; stint: number; compound: string; start: number; end: number; laps: number; pace: number; slope: number | null; slope_low: number | null; slope_high: number | null }
export interface RaceReport {
  top: string[];
  gaps: Record<string, number[][]>;
  moments: Moment[];
  climbed: { driver: string; places: number; grid: number; result: number } | null;
  led: [string, number][];
  note: string | null;
  pace: { ranking: { driver: string; gap: number; low: number; high: number; laps: number }[]; stints: StintPace[] } | null;
  model: StrategyInfo["model"] | null;
  strategies: { driver: string; actual: Strategy; best: { strategy: Strategy; delta_s: number } | null }[];
  check: { from_lap: number; laps: number; error: { model: number; average: number; last_lap: number }; driver: string; example: { lap: number; actual: number; model: number; average: number }[] } | null;
}

interface Errors { laps: number; model: number; model_without_form: number; last_lap: number; average: number; trend: number }
interface Gain { percent: number; low: number; high: number }
export interface ModelAccuracy {
  races: { loaded: number; dry: number; tuned_on: number; tested_on: number };
  seasons: { tuned_on: number[]; tested_on: number[] };
  lap_times: { all: Errors; same_tyres: Errors; after_stop: Errors; by_horizon: (Errors & { horizon: number })[]; gain_over_average: Gain; gain_over_trend: Gain; gain_over_last_lap: Gain; interval_80_covers: number; by_race: (Errors & { race: string; event: string })[] };
  pit_stops: { stops: number; cars: number; mean_miss_laps: number; median_miss_laps: number; within_3: number; within_5: number; bias_laps: number; points: { actual: number; model: number; race: string; driver: string }[] };
}
