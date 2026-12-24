/**
 * The owner's audit trail: what happened on the platform and who did it.
 * Events are only ever added, never changed.
 */
import { newId, query } from './db';

export const eventLabels = {
  account_created: 'عميل جديد',
  account_suspended: 'إيقاف عميل',
  account_activated: 'تفعيل عميل',
  subscription_changed: 'تعديل اشتراك',
  payment_recorded: 'تسجيل دفعة',
  password_reset: 'كلمة سر جديدة',
  dashboard_opened: 'دخول لوحة عميل',
  plan_saved: 'تعديل خطة',
  database_given: 'قاعدة بيانات خاصة',
  database_moved: 'نقل قاعدة البيانات',
  link_changed: 'لينك خاص للعميل',
  site_changed: 'تعديل الصفحة الرئيسية',
  owner_signed_in: 'دخول لوحة المنصة',
  demo_started: 'تجربة مجانية',
} as const;

export type EventAction = keyof typeof eventLabels;

export interface PlatformEvent {
  id: string;
  created_at: string | Date;
  actor: string;
  account_id: string | null;
  account_name: string;
  action: EventAction;
  detail: string;
}

export async function recordEvent(event: {
  actor: string;
  action: EventAction;
  account?: { id: string; name: string } | null;
  detail?: string;
}): Promise<void> {
  await query('insert into events (id, actor, account_id, account_name, action, detail) values ($1, $2, $3, $4, $5, $6)', [
    newId(),
    event.actor,
    event.account?.id ?? null,
    event.account?.name ?? '',
    event.action,
    event.detail ?? '',
  ]);
}

/** The most recent events, newest first; for one account when given. Visitors' demos are counted, not listed (see countDemos). */
export function listEvents(options: { accountId?: string; limit?: number } = {}): Promise<PlatformEvent[]> {
  return query<PlatformEvent>(
    `select id, created_at, actor, account_id, account_name, action, detail from events
     where ($1::text is null or account_id = $1) and action <> 'demo_started'
     order by created_at desc
     limit $2`,
    [options.accountId ?? null, options.limit ?? 100],
  );
}

export interface DemoCount {
  /** The product's key, as the platform names it. */
  product: string;
  today: number;
  week: number;
  month: number;
  total: number;
}

/**
 * How many visitors started a free demo of each product: today, in the last
 * 7 and 30 days, and since counting began. The platform writes one event per
 * demo started (its demo.ts); the demos themselves are deleted after a day.
 */
export async function countDemos(): Promise<{ counts: DemoCount[]; since: string | Date | null }> {
  const counts = await query<DemoCount>(
    `select detail as product,
       count(*) filter (where (created_at at time zone 'Africa/Cairo')::date = (now() at time zone 'Africa/Cairo')::date)::int as today,
       count(*) filter (where created_at > now() - interval '7 days')::int as week,
       count(*) filter (where created_at > now() - interval '30 days')::int as month,
       count(*)::int as total
     from events where action = 'demo_started'
     group by detail`,
  );
  const [first] = await query<{ since: string | Date | null }>("select min(created_at) as since from events where action = 'demo_started'");
  return { counts, since: first?.since ?? null };
}
