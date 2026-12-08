const demoStages = document.querySelector(".demo-stages");
const demoButtons = demoStages.querySelectorAll("button");
const demoTitle = document.querySelector("#demo-title");
const demoStatus = document.querySelector("#demo-status");
const demoEvidence = document.querySelector("#demo-evidence");
const demoNote = document.querySelector("#demo-note");
const demoAction = document.querySelector("#demo-action");

let stage = "verify";
let ciPassed = false;

function renderDemo() {
  const stages = {
    build: {
      title: "Build output",
      status: "Complete",
      tone: "passed",
      evidence: [
        ["Draft", "pending", "Pull request #42"],
        ["Ready", "passed", "Diff for verification"],
      ],
      note: "The runner passes the draft PR to the Verify stage.",
    },
    verify: {
      title: "Exit gate",
      status: ciPassed ? "Passed" : "Blocked",
      tone: ciPassed ? "passed" : "blocked",
      evidence: [
        ["Pass", "passed", "Lint"],
        [ciPassed ? "Pass" : "Fail", ciPassed ? "passed" : "blocked", "Invoice export tests"],
      ],
      note: ciPassed
        ? "Both required checks passed. Review can begin."
        : "Review waits for the required check to pass.",
    },
    review: {
      title: "Human review",
      status: ciPassed ? "Ready" : "Waiting",
      tone: ciPassed ? "passed" : "pending",
      evidence: [
        [ciPassed ? "Pass" : "Wait", ciPassed ? "passed" : "pending", "CI evidence"],
        ["Open", "pending", "Maintainer approval"],
      ],
      note: ciPassed
        ? "A maintainer can review the diff and evidence."
        : "The maintainer reviews after the Verify gate passes.",
    },
  };
  const current = stages[stage];

  for (const button of demoButtons) {
    button.setAttribute("aria-pressed", String(button.dataset.stage === stage));
  }

  demoTitle.textContent = current.title;
  demoStatus.textContent = current.status;
  demoStatus.dataset.tone = current.tone;
  demoNote.textContent = current.note;
  demoEvidence.replaceChildren(...current.evidence.map(([label, tone, evidence]) => {
    const item = document.createElement("li");
    const result = document.createElement("span");
    result.className = "result";
    result.dataset.tone = tone;
    result.textContent = label;
    item.append(result, evidence);
    return item;
  }));
  demoAction.textContent = ciPassed ? "Reset example CI" : "Simulate passing CI";
}

for (const button of demoButtons) {
  button.addEventListener("click", () => {
    stage = button.dataset.stage;
    renderDemo();
  });
}

demoAction.addEventListener("click", () => {
  ciPassed = !ciPassed;
  stage = "verify";
  renderDemo();
});

demoStages.hidden = false;
demoAction.hidden = false;

const copyButton = document.querySelector("#copy-example");
const copyStatus = document.querySelector("#copy-status");
const yamlExample = document.querySelector("#yaml-example");
let copyReset;

if (navigator.clipboard?.writeText) {
  copyButton.hidden = false;
  copyButton.addEventListener("click", async () => {
    clearTimeout(copyReset);
    try {
      await navigator.clipboard.writeText(yamlExample.textContent);
      copyButton.textContent = "Copied";
      copyStatus.textContent = "Example YAML copied.";
    } catch {
      const range = document.createRange();
      range.selectNodeContents(yamlExample);
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      copyButton.textContent = "YAML selected";
      copyStatus.textContent = "Example YAML selected. Use your keyboard’s copy shortcut.";
    }
    copyReset = setTimeout(() => {
      copyButton.textContent = "Copy YAML";
      copyStatus.textContent = "";
    }, 2500);
  });
}
