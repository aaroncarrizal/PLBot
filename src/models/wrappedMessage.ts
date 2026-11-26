import mongoose, { Schema, Document } from 'mongoose';

// One record per non-bot message, used to compute /wrapped.
// Filled by live tracking (src/events) and the backfill (src/utils/backfillWrapped.ts).
export interface IWrappedMessage extends Document {
  messageId: string;
  guildId: string;
  channelId: string;
  userId: string;
  createdAt: Date;
  content: string;
  attachments: number;
  mentions: string[];
  replyToUserId: string | null;
  reactionCount: number;
}

const WrappedMessageSchema: Schema = new Schema({
  messageId: { type: String, required: true, unique: true },
  guildId: { type: String, required: true },
  channelId: { type: String, required: true },
  userId: { type: String, required: true },
  createdAt: { type: Date, required: true },
  content: { type: String, default: '' },
  attachments: { type: Number, default: 0 },
  mentions: { type: [String], default: [] },
  replyToUserId: { type: String, default: null },
  reactionCount: { type: Number, default: 0 },
});

WrappedMessageSchema.index({ guildId: 1, createdAt: 1 });

export default mongoose.model<IWrappedMessage>('WrappedMessage', WrappedMessageSchema);

// Where the backfill got to in each channel, so it can resume.
export interface IWrappedBackfillState extends Document {
  channelId: string;
  year: number;
  beforeId: string | null;
  done: boolean;
}

const WrappedBackfillStateSchema: Schema = new Schema({
  channelId: { type: String, required: true },
  year: { type: Number, required: true },
  beforeId: { type: String, default: null },
  done: { type: Boolean, default: false },
});

WrappedBackfillStateSchema.index({ channelId: 1, year: 1 }, { unique: true });

export const WrappedBackfillState = mongoose.model<IWrappedBackfillState>(
  'WrappedBackfillState',
  WrappedBackfillStateSchema,
);
