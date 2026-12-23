import type { FormsMongo } from "../forms.registry";
import { capReached, monthOf } from "../rules";

export type Reservation = "reserved" | "busy" | "full";

// The organisation's monthly count of translation tokens. A call reserves its
// estimate in one conditional update, so that jobs running at once never pass
// the cap together, and settles what it was billed afterwards.
export class TranslationUsageService {
  constructor(private readonly mongo: FormsMongo) {}

  async read(now: Date, cap: number) {
    const month = monthOf(now);
    const spent = await this.mongo.db.translationUsage.raw.findOne({
      _id: month,
    });
    return {
      month,
      used: spent?.tokens ?? 0,
      cap,
      reached: capReached(spent, cap),
    };
  }

  // "busy": it may fit once the calls in flight are settled. "full": nothing
  // more is sent this month.
  async reserve(
    month: string,
    estimate: number,
    cap: number,
  ): Promise<Reservation> {
    const raw = this.mongo.db.translationUsage.raw;
    await this.ensure(month);
    const { modifiedCount } = await raw.updateOne(
      {
        _id: month,
        tokens: { $lte: cap - estimate },
        $or: [{ stoppedAt: null }, { stoppedAt: { $lt: cap } }],
      },
      { $inc: { tokens: estimate, reserved: estimate } },
    );
    if (modifiedCount === 1) return "reserved";
    const stopped = await raw.updateOne(
      { _id: month, reserved: { $lte: 0 } },
      { $set: { stoppedAt: cap } },
    );
    return stopped.matchedCount === 1 ? "full" : "busy";
  }

  async settle(month: string, estimate: number, billed: number) {
    await this.mongo.db.translationUsage.raw.updateOne(
      { _id: month },
      { $inc: { tokens: billed - estimate, reserved: -estimate } },
    );
  }

  private async ensure(month: string) {
    try {
      await this.mongo.db.translationUsage.raw.updateOne(
        { _id: month },
        { $setOnInsert: { tokens: 0, reserved: 0, stoppedAt: null } },
        { upsert: true },
      );
    } catch (error) {
      // Another job made it first.
      if ((error as { code?: number }).code !== 11000) throw error;
    }
  }
}
