import { background } from "../../core/shared/background";
import {
  translationAvailable,
  translationSetup,
} from "./forms.translation-setup";
import type { FormDocument } from "./models";
import { targetsOf } from "./rules";

const tasks = background();

// Queues a form's translation without making the write that asked for it wait,
// or fail when Redis is down.
export function queueTranslation(organisationId: string, form: FormDocument) {
  const setup = translationSetup();
  const { queue } = setup;
  if (!translationAvailable(setup) || !queue || targetsOf(form).length === 0) {
    return;
  }
  const formId = form.id;
  const projectId = form.projectId.toHexString();
  tasks.run("queueing a form translation", () =>
    queue.add(
      { organisationId, projectId, formId },
      { debounce: { key: `${organisationId}:${formId}`, wait: "5s" } },
    ),
  );
}

export const translationsQueued = () => tasks.settled();
