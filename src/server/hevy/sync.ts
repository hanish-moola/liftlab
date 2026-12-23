import { and, eq, inArray } from "drizzle-orm";
import type { Workout } from "../../core/types";
import { hevyForUser } from "../auth/connection";
import type { Database } from "../db";
import { connections, exercises, sets, webhookEvents, workouts } from "../db/schema";
import type { Tx } from "../live/accounts";
import { awards, settle } from "../live/settle";
import { loadState, lockConnection } from "../live/state";
import type { HevyEvent, HevyWorkout } from "./client";

type Template = typeof exercises.$inferSelect;
type Api = ReturnType<typeof hevyForUser>;

async function templatesFor(api: Api, lifterId: string, templates: Map<string, Template>,
  batch: HevyWorkout[], catalog: boolean) {
  const incoming = [];
  if (catalog) {
    for (let page = 1; ; page++) {
      const response = await api.templates(page);
      incoming.push(...response.exercise_templates);
      if (page >= response.page_count) break;
    }
  }
  const known = new Set([...templates.keys(), ...incoming.map(t => t.id)]);
  for (const workout of batch) {
    for (const { exercise_template_id: id } of workout.exercises) {
      if (known.has(id)) continue;
      const template = await api.template(id);
      if (template.id !== id) throw new Error("Invalid exercise template");
      incoming.push(template);
      known.add(id);
    }
  }
  return incoming.map(t => {
    const row = { lifterId, templateId: t.id, title: t.title, type: t.type, primaryMuscle: t.primary_muscle_group ?? null };
    templates.set(t.id, row);
    return row;
  });
}

// Allowlist fields at the boundary, including on edits. Workout and exercise
// instance titles, notes, media and other free text never reach a query.
async function replace(tx: Tx, lifterId: string, w: HevyWorkout, templates: Map<string, Template>): Promise<Workout> {
  const { id } = w;
  await tx.delete(workouts).where(and(eq(workouts.lifterId, lifterId), eq(workouts.id, id)));
  const startTime = new Date(w.start_time);
  const updatedAt = new Date(w.updated_at);
  const createdAt = w.created_at ? new Date(w.created_at) : null;
  await tx.insert(workouts).values({ lifterId, id, startTime, updatedAt, createdAt });
  const rows = w.exercises.flatMap(e => e.sets.map(s => ({
    lifterId, workoutId: id, id: `${e.index}:${s.index}`, templateId: e.exercise_template_id,
    type: s.type, weightKg: s.weight_kg, reps: s.reps,
  })));
  if (rows.length) await tx.insert(sets).values(rows);
  return {
    lifterId, id, startTime: +startTime, updatedAt: +updatedAt, createdAt: +(createdAt ?? updatedAt),
    sets: rows.map(row => ({ ...row, exercise: templates.get(row.templateId)! })),
  };
}

async function poll(api: Api, since: Date | null) {
  const events: HevyEvent[] = [];
  for (let page = 1; ; page++) {
    const response = await api.events(page, since?.toISOString());
    events.push(...response.events);
    if (page >= response.page_count) return events.reverse();
  }
}

export async function sync(db: Database, lifterId: string, workoutId?: string) {
  const api = hevyForUser(db, lifterId);
  const where = eq(connections.userId, lifterId);
  const existing = await db.select().from(exercises).where(eq(exercises.lifterId, lifterId));
  const templates = new Map(existing.map(t => [t.templateId, t]));
  for (;;) {
    const [cursor] = await db.select().from(connections).where(where);
    if (!cursor) return;
    const { syncPage, eventsSince } = cursor;
    const started = new Date(Date.now());
    const page = syncPage ? await api.workouts(syncPage) : null;
    const events = page ? [] : await poll(api, eventsSince);
    const ids = events.map(e => e.type === "updated" ? e.workout.id : e.id);
    // A retry may overlap a previous feed page or arrive after deletion.
    // Never restore a deleted workout from an older snapshot or webhook.
    const check = workoutId ? [...ids, workoutId] : ids;
    const removed = check.length ? await db.select().from(webhookEvents).where(and(
      eq(webhookEvents.userId, lifterId), eq(webhookEvents.type, "deleted"), inArray(webhookEvents.workoutId, check),
    )) : [];
    const deleted = new Set(removed.map(e => e.workoutId));
    if (!page && workoutId && !ids.includes(workoutId) && !deleted.has(workoutId)) {
      const workout = await api.workout(workoutId);
      if (workout.id !== workoutId) throw new Error("Invalid workout");
      events.push({ type: "updated", workout });
    }
    const batch = page?.workouts ?? events.flatMap(e => e.type === "updated" ? [e.workout] : []);
    const incoming = await templatesFor(api, lifterId, templates, batch, syncPage === 1);

    // No network under row locks. If a competing worker advanced the cursor,
    // refetch from its checkpoint instead of committing stale snapshots.
    const done = await db.transaction(async tx => {
      const current = await lockConnection(tx, lifterId);
      if (!current) return true;
      if (current.syncPage !== syncPage || current.eventsSince?.getTime() !== eventsSince?.getTime()) return false;
      if (incoming.length) await tx.insert(exercises).values(incoming).onConflictDoNothing();
      if (page && syncPage) {
        for (const w of page.workouts) await replace(tx, lifterId, w, templates);
        await tx.update(connections).set({
          syncPage: syncPage < page.page_count ? syncPage + 1 : null,
          eventsSince: eventsSince ?? started,
        }).where(where);
        return false;
      }

      const state = await loadState(tx, lifterId);
      for (const event of events) {
        const id = event.type === "updated" ? event.workout.id : event.id;
        if (deleted.has(id)) continue;
        const previous = state.history.find(w => w.id === id);
        let occurredAt: number;
        if (event.type === "deleted") {
          deleted.add(id);
          await tx.insert(webhookEvents).values({ userId: lifterId, type: "deleted", workoutId: id }).onConflictDoNothing();
          if (!previous) continue;
          occurredAt = event.deleted_at ? Date.parse(event.deleted_at) : state.now;
          await tx.delete(workouts).where(and(eq(workouts.lifterId, lifterId), eq(workouts.id, id)));
          state.history = state.history.filter(w => w.id !== id);
        } else {
          occurredAt = Date.parse(event.workout.updated_at);
          if (previous && previous.updatedAt >= occurredAt) continue;
          const workout = await replace(tx, lifterId, event.workout, templates);
          state.history = [...state.history.filter(w => w.id !== id), workout];
        }
        const kind = event.type === "deleted" ? "delete" : previous ? "edit" : "sync";
        // Settle before applying the next revision, even when the poll was late.
        await settle(tx, state, { kind, workoutId: id, occurredAt, id: JSON.stringify([id, occurredAt]) });
        if (event.type === "updated") {
          await awards(tx, state, current.hevyUserId, Date.parse(event.workout.start_time));
        }
      }
      await settle(tx, state);
      await tx.update(connections).set({ eventsSince: started }).where(where);
      return true;
    });
    if (done) return;
  }
}
