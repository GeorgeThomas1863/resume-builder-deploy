import "./styles.css";
import "./media-styles.css";
import { buildInputForm, initializeModelSelects } from "./form.ts";
import { loadModelLineup } from "./model-select.ts";
import { bindMainEvents, restoreResumeUpload } from "./events.ts";
import { preloadPiiModel } from "./pii-model.ts";

async function initializeMainPage(): Promise<void> {
  preloadPiiModel();
  await loadModelLineup();
  appendInputForm();
  initializeModelSelects();
  bindMainEvents();
  restoreResumeUpload();
}

function appendInputForm(): void {
  const display = document.getElementById("display-element");
  if (!display) throw new Error("Cannot initialize main page: display-element is missing");
  display.append(buildInputForm());
}

void initializeMainPage();
