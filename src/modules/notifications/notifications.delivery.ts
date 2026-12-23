import type {
  Dispatcher,
  Mailer,
  PushOptions,
  Recipients,
  Render,
} from "@softistx/notify";
import type { NotificationKind } from "./notifications.model";

// How notices leave the application: bound by the server at boot
// (notifications.worker.ts) or by a spec. With none bound (a script, a spec
// that sends nothing) notices are only listed in the application.
export interface Delivery {
  dispatcher: Dispatcher;
  recipients: Recipients;
  // The words of a pushed or mailed notice.
  render?: Render<NotificationKind>;
  mail?: Mailer;
  // The https origin the links of a mail start with; no mail without it.
  baseUrl?: string;
  push?: PushOptions;
  clock?: () => Date;
}

export const noDelivery: Delivery = {
  dispatcher: { enqueue: async () => {} },
  recipients: {
    contact: async () => ({ locale: "en", canReceive: false }),
  },
};

let bound: Delivery = noDelivery;

export const boundDelivery = () => bound;

// Binds `next`; answers a function that puts the previous one back.
export function useDelivery(next: Delivery): () => void {
  const previous = bound;
  bound = next;
  return () => {
    bound = previous;
  };
}
