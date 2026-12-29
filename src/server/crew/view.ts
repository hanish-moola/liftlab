import type { ReactionId } from "../../components/crew/reactions";
import { RUST } from "../../core/config";
import { rustDaysBetween, rustValue } from "../../core/rust/value";
import type { Market, Odds, Side, Unit } from "../../core/types";
import type { Database } from "../db";
import { maintainCrew } from "./balances";
import { memberId } from "./membership";
import type { ShareMarket } from "./service";

interface SharedLine {
  id: string;
  market: Market;
  exercise: string | null;
  unit: Unit;
  calledKg: number | null;
  line: number | null;
  status: "open" | "closed" | "settled" | "void";
  scheduledExpiryMs: number | null;
  winner: Side | null;
  resultValue: number | null;
  odds: Odds;
  calls: { name: string; self: boolean; side: Side; result: "win" | "loss" | "void" | null }[];
  replies: { name: string; self: boolean; reaction: ReactionId }[];
}

interface MemberRow {
  id: string;
  role: string;
  display_name: string;
  points: number;
  time_zone: string;
  paused: boolean;
  sharing: ShareMarket[] | null;
  lines: SharedLine[] | null;
  picks: { exercise: string; last: string | null }[] | null;
  breaks: { start: string; end: string }[] | null;
}

// Internal timestamps are only inputs to the core ring calculation. Never
// serialize a member row or a workout, even for the viewer's own preview.
function publicMember(row: MemberRow, now: number) {
  const displayName = row.display_name;
  if (row.paused) return { displayName, status: "paused" as const };
  const context = {
    lifterId: row.id, timeZone: row.time_zone, history: [],
    pauses: (row.breaks ?? []).map(p => ({
      lifterId: row.id, start: Date.parse(p.start), end: Date.parse(p.end),
    })),
  };
  const ring = (row.picks ?? []).map(({ exercise, last }) => ({
    exercise, value: last ? rustValue(rustDaysBetween(context, Date.parse(last), now)) : RUST.fresh,
  }));
  return { displayName, lines: row.lines ?? [], ring };
}

// One statement makes membership, active grants, pause and content a single
// snapshot. Open lines are shareable immediately. Results before the current
// opt-in stay private, including after disabling and re-enabling a market.
export async function crewView(db: Database, viewerId: string, crewId: string) {
  if (!await maintainCrew(db, crewId, viewerId)) return null;
  const now = Date.now();
  const at = new Date(now).toISOString();
  const rows = await db.$client<MemberRow[]>`
    with members as (
      select u.id, u.display_name, u.time_zone, m.role
      from memberships viewer
      join memberships m on m.crew_id = viewer.crew_id
      join users u on u.id = m.user_id
      where viewer.crew_id = ${crewId} and viewer.user_id = ${viewerId}
    ), grants as (
      select s.lifter_id, s.market, s.enabled_at
      from shares s join members m on m.id = s.lifter_id
      where s.crew_id = ${crewId} and s.disabled_at is null
    ), roster as (
      select m.*, exists (
        select 1 from pauses p where p.lifter_id = m.id
          and p.start <= ${at} and (p."end" is null or p."end" > ${at})
      ) and exists (select 1 from grants g where g.lifter_id = m.id) as paused,
      exists (select 1 from grants g where g.lifter_id = m.id and g.market = 'ring') as ring
      from members m
    )
    select r.id, r.display_name, r.time_zone, r.paused, r.role,
      (select coalesce(sum(b.amount), 0)::integer from ledger b
        where b.crew_id = ${crewId} and b.user_id = r.id) as points,
      case when r.id = ${viewerId} then (
        select jsonb_agg(market order by market) from grants where lifter_id = r.id
      ) end as sharing,
      case when not r.paused then (
        select jsonb_agg(jsonb_build_object(
          'id', l.id, 'market', l.market, 'exercise', e.title, 'unit', l.unit,
          'calledKg', l.called_kg, 'line', l.line, 'odds', l.odds,
          'calls', coalesce((
            select jsonb_agg(jsonb_build_object(
              'name', m.display_name, 'self', m.id = ${viewerId}, 'side', c.side, 'result', c.result
            ) order by m.display_name, m.id)
            from calls c join members m on m.id = c.caller_id
            where c.crew_id = ${crewId} and c.line_id = l.id and exists (
              select 1 from calls mine where mine.line_id = l.id
                and mine.caller_id = ${viewerId} and mine.crew_id = ${crewId}
            )
          ), '[]'::jsonb),
          'replies', coalesce((
            select jsonb_agg(jsonb_build_object(
              'name', m.display_name, 'self', m.id = ${viewerId}, 'reaction', a.reaction
            ) order by m.display_name, m.id)
            from reactions a join members m on m.id = a.user_id
            where a.crew_id = ${crewId} and a.line_id = l.id
          ), '[]'::jsonb),
          -- A workout can close calls while the line is still awaiting settlement.
          -- Only the original schedule drives the feed countdown.
          'scheduledExpiryMs', case when l.status = 'open'
            then (extract(epoch from l.expires_at) * 1000)::bigint end,
          'status', case when l.status = 'open' and (
            l.opened_at > ${at} or l.expires_at <= ${at} or l.locks_at < ${at}
          ) then 'closed' else l.status end,
          'winner', case when l.status = 'settled' then l.winner end,
          'resultValue', case when l.status = 'settled' then l.result_value end
        ) order by l.opened_at desc, l.id)
        from grants g join lines l on l.lifter_id = g.lifter_id and l.market = g.market
        left join exercises e on e.lifter_id = l.lifter_id and e.template_id = l.template_id
        where g.lifter_id = r.id and (l.status = 'open' or l.settled_at >= g.enabled_at)
      ) end as lines,
      case when r.ring and not r.paused then (
        select jsonb_agg(jsonb_build_object('exercise', e.title, 'last', (
          select max(w.start_time) from workouts w
          join sets s on s.lifter_id = w.lifter_id and s.workout_id = w.id
          where w.lifter_id = r.id and s.template_id = pick.template_id
            and s.type <> 'warmup' and w.start_time < ${at}
            and not exists (
              select 1 from pauses p where p.lifter_id = r.id and p.start <= w.start_time
                and (p."end" is null or p."end" > w.start_time)
            )
        )) order by pick.added_at)
        from ring_lifts pick join exercises e on e.lifter_id = r.id and e.template_id = pick.template_id
        where pick.lifter_id = r.id and pick.added_at <= ${at}
          and (pick.removed_at is null or pick.removed_at > ${at})
      ) end as picks,
      case when r.ring and not r.paused then (
        select jsonb_agg(jsonb_build_object('start', p.start, 'end', p."end"))
        from pauses p where p.lifter_id = r.id and p."end" <= ${at}
      ) end as breaks
    from roster r order by r.display_name, r.id
  `;
  // Let the viewer preview their own member card even with duplicate names.
  const selfIndex = rows.findIndex(row => row.id === viewerId);
  if (selfIndex < 0) return null;
  return {
    crewId, selfIndex, sharing: rows[selfIndex]!.sharing ?? [],
    standings: rows.map((row, index) => ({ name: row.display_name, points: row.points, index }))
      .sort((a, b) => b.points - a.points),
    ...(rows[selfIndex]!.role === "owner" && {
      removable: rows.flatMap((row, index) =>
        index === selfIndex ? [] : [{ index, memberId: memberId(crewId, row.id) }]),
    }),
    members: rows.map(row => publicMember(row, now)),
  };
}
