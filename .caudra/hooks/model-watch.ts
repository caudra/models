const today = now().date;

if (event.trigger === "goal_finished") {
  if (typeof state.condition !== "string" || event.condition !== state.condition) {
    skip("not a model-watch goal");
  }
  const started: string = state.running;
  state.running = null;
  state.condition = null;
  if (event.verdict === "met") {
    state.since = started;
    await notify(`model-watch: the survey started ${started} finished. Review its commits before you push.`);
    skip("survey finished");
  }
  await notify(`model-watch: the survey started ${started} ended ${event.verdict}. The next run covers the same dates.`);
  skip(`survey ${event.verdict}`);
}

if (state.last_run === today) skip("already ran today");
if (event.session.goal !== null) skip("the session has another goal");

const since: string = state.since ?? args.first_since;
const condition = [
  `The model-watch survey of ${today} is finished.`,
  "Start on main with a clean tree: run git fetch origin, and stop to report if local main has diverged from origin/main.",
  `Then follow .caudra/skills/model-updates/SKILL.md for every change since ${since}:`,
  `run make import and make audit SINCE=${since}, read every source the skill lists and every decision-model and embedding-model source,`,
  "and apply each confirmed change with make build and make check, one commit per provider, as the skill says.",
  `Write the expanded report to reports/${today}.md.`,
  "Do not push. End with a summary of the commits and of every finding left for a person.",
].join(" ");

const goal = await set_goal(condition, { continuation_limit: args.continuation_limit, expires: "20h" });
state.last_run = today;
state.running = today;
state.condition = goal.condition;
