import type { Prediction } from './predict';

export interface ProfileState {
  id: number;
  user_id: number;
  name: string;
  cycle_len: number;
  period_len: number;
  luteal_len: number;
}

export interface PeriodState {
  id: number;
  start_date: string;
  end_date: string | null;
}

export interface LogState {
  id: number;
  log_date: string;
  flow: number;
  mood: string | null;
  pain: number | null;
  discharge: string | null;
  symptoms: string[];
  bbt: string | null;
  notes: string | null;
}

export interface ShareState {
  token: string;
  revoked_at: string | null;
  created_at: string | null;
}

export interface AppState {
  role: string;
  profile: ProfileState;
  periods: PeriodState[];
  logs: LogState[];
  prediction: Prediction;
  today: string;
  share: ShareState | null;
}
