import type { RoundSchedule, RoundWindow } from './rounds.js';

export interface SiteRow {
  tour_site_id: string;
  owner_user_id: string;
  name: string;
  center_lat: number;
  center_lng: number;
  radius_m: number;
  round_days: number[];
  round_every_min: number;
  round_from: string;
  round_to: string;
  schedule_changed_date: Date;
  created_date: Date;
  updated_date: Date;
  deleted_date: Date | null;
}

export interface CheckpointRow {
  tour_checkpoint_id: string;
  tour_site_id: string;
  name: string;
  note: string | null;
  lat: number;
  lng: number;
  radius_m: number | null;
  created_date: Date;
  updated_date: Date;
  deleted_date: Date | null;
}

export interface QrRow {
  tour_qr_code_id: string;
  tour_checkpoint_id: string;
  token: string;
  print_code: string;
  status: 'active' | 'revoked';
  revoked_date: Date | null;
  created_date: Date;
}

export interface GuardRow {
  tour_guard_id: string;
  owner_user_id: string;
  guard_user_id: string;
  status: 'pending' | 'active' | 'declined' | 'cancelled' | 'ended';
  decided_date: Date | null;
  ended_by: string | null;
  guard_name: string;
  guard_phone: string;
}

export interface InviteRow {
  tour_guard_invite_id: string;
  owner_user_id: string;
  phone: string;
  invite_name: string;
  token_hash: string;
  status: 'pending' | 'accepted' | 'declined' | 'expired' | 'cancelled';
  expires_date: Date;
  guard_user_id: string | null;
  decided_date: Date | null;
  created_date: Date;
}

export interface ScanRow {
  tour_scan_log_id: string;
  user_id: string;
  tour_site_id: string | null;
  tour_checkpoint_id: string | null;
  method: 'qr' | 'code';
  result: 'pass' | 'fail' | 'retry';
  reason: string | null;
  distance_site_m: number | null;
  distance_point_m: number | null;
  round_start_date: Date | null;
  created_date: Date;
}

export interface IssueRow {
  tour_issue_id: string;
  tour_scan_log_id: string;
  tour_site_id: string;
  tour_checkpoint_id: string;
  user_id: string;
  note: string;
  status: 'open' | 'resolved';
  resolved_date: Date | null;
  created_date: Date;
}

export interface RoundRow {
  tour_round_id: string;
  tour_site_id: string;
  round_start_date: Date;
  round_end_date: Date;
  total: number;
  done: number;
  missed_checkpoint_ids: string[];
  created_date: Date;
}

export const iso = (d: Date | null | undefined): string | null => (d ? new Date(d).toISOString() : null);

export function scheduleOf(s: SiteRow): RoundSchedule {
  return {
    days: s.round_days,
    every_min: s.round_every_min,
    from: s.round_from,
    to: s.round_to,
  };
}

export function scheduleJson(s: SiteRow) {
  return {
    days: s.round_days,
    every_h: s.round_every_min / 60,
    from: s.round_from,
    to: s.round_to,
  };
}

export function roundJson(r: RoundWindow | null): { start_at: string; end_at: string } | null {
  return r ? { start_at: r.start.toISOString(), end_at: r.end.toISOString() } : null;
}

export interface SiteJson {
  id: string;
  name: string;
  center: { lat: number; lng: number };
  radius_m: number;
  schedule: { days: number[]; every_h: number; from: string; to: string };
  progress: { done: number; total: number };
  current_round: { start_at: string; end_at: string } | null;
  next_round: { start_at: string; end_at: string } | null;
  missed_24h: number;
  open_issues: number;
  created_at: string;
}

export interface CheckpointJson {
  id: string;
  name: string;
  note: string | null;
  lat: number;
  lng: number;
  radius_m: number | null;
  status: 'todo' | 'done' | 'issue';
  last_scan_at: string | null;
  last_guard_name: string | null;
}

export interface GuardJson {
  id: string;
  name: string;
  phone: string;
  status: 'active' | 'pending';
  sites: { id: string; name: string }[];
  invite: { id: string; status: string; expires_at: string } | null;
}

export interface OwnerScanJson {
  id: string;
  at: string;
  method: 'qr' | 'code';
  result: 'pass' | 'fail' | 'retry';
  reason: string | null;
  checkpoint_name: string | null;
  guard_name: string | null;
  distance_point_m: number | null;
  round_start_at: string | null;
}

export interface IssueJson {
  id: string;
  site_id: string;
  checkpoint_name: string | null;
  guard_name: string | null;
  note: string;
  status: 'open' | 'resolved';
  created_at: string;
  resolved_at: string | null;
}

export interface RoundJson {
  id: string;
  start_at: string;
  end_at: string;
  total: number;
  done: number;
  missed: { id: string; name: string }[];
}

export const qrUrl = (base: string, token: string) => `${base}/p/${token}`;
export const inviteUrl = (base: string, token: string) => `${base}/g/${token}`;
