// Fitness field guide & daily reminder engine: 45 rotating daily tips,
// 12 structured study chapters, and the 27-video index distilled from
// Jon Mango (@jmangofit). Pure data & functions (no DOM, no IndexedDB) so
// everything runs offline and under `node --test`.

const DAY_MS = 86400000;

export const TOPICS = [
  { id: "all", label: "All" },
  { id: "mindset", label: "Mindset" },
  { id: "cutting", label: "Cutting" },
  { id: "satiety", label: "Macros & Food" },
  { id: "scale", label: "Scale & Audit" },
  { id: "metabolism", label: "Metabolism" },
  { id: "training", label: "Training & Recovery" },
  { id: "cardio", label: "Cardio" },
  { id: "sleep", label: "Sleep & T" },
  { id: "building", label: "Building" },
];

export const topicLabel = (id) => TOPICS.find((t) => t.id === id)?.label ?? id;

// Calendar day number (UTC midnight, immune to DST shifts).
export function dayNumber(key) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(key ?? ""));
  return m ? Math.round(Date.UTC(+m[1], +m[2] - 1, +m[3]) / DAY_MS) : 0;
}

// ---------- 45 daily tips (tane-style daily rotation) ----------

export const DAILY_TIPS = [
  {
    id: "root-cause",
    topic: "mindset",
    chapterId: "mindsets",
    videoNum: "#09",
    title: "Fix the root cause, and the symptom disappears",
    body: "Binging, weekend blow-ups, diet fatigue, and poor sleep are symptoms — not willpower failures. Fix the upstream driver (deficit size, meal timing, food volume, or sleep) instead of trying to white-knuckle the moment.",
    quote: "Binging is not the problem. It is a symptom.",
  },
  {
    id: "two-scale-numbers",
    topic: "scale",
    chapterId: "scale-mastery",
    videoNum: "#19",
    title: "Know your two numbers: 7-day average & 4-week % rate",
    body: "Weigh every morning dry (post-restroom, pre-food/water) for a true 7-day average, then track your 4-week moving average in % body weight per week. On a cut, aim for −0.5% to −1.0% BW/week — it scales to your size and naturally slows as you get leaner.",
  },
  {
    id: "pears-goat",
    topic: "satiety",
    chapterId: "macros-foods",
    videoNum: "#08",
    title: "One pear a day keeps diet fatigue away",
    body: "Pears are top-tier for satiety, fiber, and sweet-tooth control: two decent pears (400 g) run ~200–220 kcal. Hit 3+ fruit and 5+ veggie servings daily to make cutting feel effortless.",
    quote: "Unsexy as it may be, nobody overeats on pears.",
  },
  {
    id: "king-of-recovery",
    topic: "training",
    chapterId: "training-recovery",
    videoNum: "#17",
    title: "The king of recovery is doing less",
    body: "Recovery isn't earned by piling on massages, cupping, foam rolling, or 25k-step 'recovery' walks — those all draw from your Recovery Window. When life stress or a deficit climbs, subtract training volume and actually relax.",
    quote: "You don't add things to increase recovery — you subtract them.",
  },
  {
    id: "sleep-bed-math",
    topic: "sleep",
    chapterId: "sleep",
    videoNum: "#13",
    title: "Subtract 30 minutes from time in bed for actual sleep",
    body: "11 pm to 6 am is 7 hours in bed, which is only ~6.5 hours of actual sleep ('mid'). To hit the dialed 8–9 hour zone, budget 8.5 to 9 hours in bed.",
  },
  {
    id: "potatoes-300",
    topic: "satiety",
    chapterId: "macros-foods",
    videoNum: "#18",
    title: "Swap rice and pasta for potatoes while cutting",
    body: "Potatoes sit roughly 300% higher on the satiety index than rice — about 3× the fullness for identical calories. Russet, white, or Japanese sweet potatoes all work.",
  },
  {
    id: "three-days-not-trend",
    topic: "scale",
    chapterId: "scale-mastery",
    videoNum: "#22",
    title: "Three days on the scale is never a trend",
    body: "90–99% of daily weight swings (±0.4 to ±1.2 lb) are water, glycogen, and gut volume — not body fat. Wait for >1–2 weeks of trend before touching calories or cardio.",
  },
  {
    id: "med-cardio",
    topic: "cardio",
    chapterId: "cardio",
    videoNum: "#12",
    title: "Keep cardio short, hard enough, and tracked like a lift",
    body: "You don't need hours of boring cardio. Two post-lift HIIT bouts/week (≤8 min in Zone 4–5 on rower or bike) plus short Zone 3 work builds VO2max, insulin sensitivity, and between-set recovery. Beat your output in the same time window.",
  },
  {
    id: "routine-over-willpower",
    topic: "mindset",
    chapterId: "mindsets",
    videoNum: "#14",
    title: "Make one high-leverage routine change instead of pushing willpower",
    body: "Put the walking pad under the desk, lay gym clothes out the night before, or batch-cook chicken every two weeks. A dialed routine removes daily friction; a chaotic routine guarantees slip-ups no matter how hard you try.",
  },
  {
    id: "raw-vs-cooked",
    topic: "scale",
    chapterId: "tracking-audit",
    videoNum: "#06",
    title: "Match raw vs. cooked food entries — or miss 300+ kcal/day",
    body: "Weighing raw or cooked both work, as long as your tracker entry matches the state you weighed. Logging cooked chicken breast under a raw entry silently throws off your math by hundreds of calories.",
  },
  {
    id: "bulk-slow-cut-fast",
    topic: "building",
    chapterId: "periodization",
    videoNum: "#24",
    title: "Spend 3/4 to 7/8 of your lifting life well-fed, not dieting",
    body: "Most lifters spin their wheels losing the same 10 lb for a decade. Get lean once, then alternate 12–36 month lean building phases with crisp ≤3-month cuts (0.5–1.0% BW/wk — steady, not crash).",
  },
  {
    id: "pre-binge-breaker",
    topic: "satiety",
    chapterId: "diet-fatigue",
    videoNum: "#09",
    title: "Use the pear + 500 mL water pre-binge circuit breaker",
    body: "When an urge to binge hits, give yourself full permission to eat whatever you want — ONLY after finishing 1–2 pears (~200 g each) and chugging 500 mL of water. Use a tiny sliver of discipline upfront and let physical fullness win.",
  },
  {
    id: "steps-floor-8500",
    topic: "metabolism",
    chapterId: "metabolism",
    videoNum: "#15",
    title: "Under 8,500 steps a day means life is too convenient",
    body: "Small intentional inconveniences compound: park at the back of the lot, take stairs, walk short errands. Jumping from 8.5k to 10k–15k steps/day quietly transforms energy balance without crushing recovery.",
  },
  {
    id: "fat-floor-50g",
    topic: "satiety",
    chapterId: "macros-foods",
    videoNum: "#16",
    title: "Respect the ~50 g/day dietary fat floor",
    body: "Keeping fats near 20% of calories (~50–70 g/day) leaves room for performance-fueling carbs, but dropping well below ~50 g/day triggers a delayed hormonal crash ~3 months later (low testosterone or missed cycles).",
  },
  {
    id: "look-feel-perform",
    topic: "mindset",
    chapterId: "scale-mastery",
    videoNum: "#22",
    title: "Look, feel, and perform outrank scale weight",
    body: "The scale is 1 of 5 puzzle pieces alongside nutrition, training, 4-week measurements, and photos. Detaching from the scale doesn't mean ditching it — it means reading it calmly as feedback.",
  },
  {
    id: "mechanical-tension",
    topic: "training",
    chapterId: "training-recovery",
    videoNum: "#26",
    title: "Chase mechanical tension, not soreness or the pump",
    body: "Muscle damage from junk volume forces recovery resources to repair tissue back to baseline before new muscle can be built. Push 0–2 RIR with clean standardized form and track effective reps, not soreness.",
  },
  {
    id: "sleep-anchor-one",
    topic: "sleep",
    chapterId: "sleep",
    videoNum: "#13",
    title: "Anchor at least one side of sleep 7 days a week",
    body: "Lock either your wake time (even after an off night) or your bedtime every single day. Anchoring one side synchronizes circadian hormones so you wake clear without grogginess.",
  },
  {
    id: "weigh-in-grams",
    topic: "scale",
    chapterId: "tracking-audit",
    videoNum: "#06",
    title: "Ditch cups and tablespoons — weigh in grams",
    body: "A 'tablespoon' of peanut butter easily holds 2×–3× the labeled gram serving, and cups vary wildly by food. As you get leaner (Stage 2–3), weighing everything in grams closes the gap between logged and real intake.",
  },
  {
    id: "slow-is-smooth",
    topic: "cutting",
    chapterId: "cutting",
    videoNum: "#16",
    title: "Slow is smooth, and smooth is fast",
    body: "Aggressive crash cuts spike hunger, tank energy availability, and trigger weekend rebounds that make the cut take twice as long. A steady −0.5% BW/week pace can run for months with almost zero diet fatigue.",
  },
  {
    id: "peri-workout-macros",
    topic: "satiety",
    chapterId: "diet-fatigue",
    videoNum: "#18",
    title: "Keep fats low around your workout and stack carbs there",
    body: "Avoid eating 20–40 g of fat right before lifting. Pre-workout: high carb, moderate-low protein, low fat. Post-workout: high carb, high protein, low fat. Save dietary fats for meals away from training.",
  },
  {
    id: "brain-dump-sleep",
    topic: "sleep",
    chapterId: "sleep",
    videoNum: "#13",
    title: "Clear your mental RAM with a nightly Brain Dump",
    body: "Open loops and unfinished tasks overheat your brain in bed. Write tomorrow's plan (or your whole week) into a list before lights-out so your head hits the pillow clear and asleep in minutes.",
  },
  {
    id: "love-handles-veto",
    topic: "cutting",
    chapterId: "periodization",
    videoNum: "#02",
    title: "If you still have love handles, the cut isn't finished",
    body: "Finish one true cut to baseline leanness (~8–10% men / ~18–20% women) before ever starting a build phase. Bailing early into a bulk hides how much muscle you really have and delays learning cutting skills.",
  },
  {
    id: "relative-strength",
    topic: "training",
    chapterId: "cutting",
    videoNum: "#01",
    title: "Judge cutting lifts by relative strength, not raw PRs",
    body: "Losing 1–2 reps while 15 lb lighter means your strength-to-bodyweight ratio went UP. Don't panic-quit a cut or change your split just because absolute numbers plateau while dropping fat.",
  },
  {
    id: "steps-not-cardio",
    topic: "cardio",
    chapterId: "cardio",
    videoNum: "#25",
    title: "10,000+ steps does not replace dedicated cardio",
    body: "Walking is great for NEAT and energy balance, but it won't meaningfully raise VO2max or lower resting heart rate. Keep ≥2 dedicated HR-elevating sessions/week year-round (and count those steps toward your daily total).",
  },
  {
    id: "hydration-jug",
    topic: "satiety",
    chapterId: "diet-fatigue",
    videoNum: "#18",
    title: "Systematize hydration with the 1-liter jug rule",
    body: "Fill a 1 L bottle and finish it 3 times a day (3 L outside workouts; scale to 2 L or 4 L for body size). Dehydration magnifies diet fatigue and causes confusing scale rebounds.",
  },
  {
    id: "staying-lean-skill",
    topic: "mindset",
    chapterId: "mindsets",
    videoNum: "#04",
    title: "Staying lean is a different skill than getting lean",
    body: "That's why ~10% of people get in shape and lose it. Getting lean uses deficit execution; staying lean uses a 6-week reverse to maintenance, daily weight guardrails, and whole-food habits you never abandon.",
  },
  {
    id: "macro-consistency",
    topic: "satiety",
    chapterId: "diet-fatigue",
    videoNum: "#18",
    title: "Steady daily macros beat wild day-to-day swings",
    body: "Hitting 120 g fat Tuesday and 55 g fat Wednesday destabilizes energy and hunger even when calories match. Keep protein locked and carbs/fats consistent day to day.",
  },
  {
    id: "weekend-wipeout",
    topic: "scale",
    chapterId: "tracking-audit",
    videoNum: "#06",
    title: "Track all 7 days — two untracked weekend days erase five good ones",
    body: "Eating 2,100 kcal Mon–Fri and 4,500+ kcal Sat–Sun wipes out the entire week's deficit. Simplify your staple meals so 7/7 tracking feels effortless, not robotic.",
  },
  {
    id: "eating-window-cut",
    topic: "cutting",
    chapterId: "diet-fatigue",
    videoNum: "#20",
    title: "Tighten your eating window as calories drop",
    body: "There's no magic in intermittent fasting — compressing a 15-hour window down to ~8–10 hours and shifting from 6 tiny snacks to 3 real meals simply packs more fullness into each meal.",
  },
  {
    id: "cardio-machine-cals",
    topic: "cardio",
    chapterId: "cardio",
    videoNum: "#25",
    title: "Standardize cardio by machine calories, not loose time",
    body: "Machine calorie displays aren't exact, but their formula is consistent. Set a target (e.g., 150 kcal) and try to beat your time next week (10:00 → 9:45) instead of sandbagging an arbitrary 30-minute timer.",
  },
  {
    id: "sleep-cutoffs",
    topic: "sleep",
    chapterId: "sleep",
    videoNum: "#13",
    title: "Protect sleep with the 3-hour food & 10-hour stim cutoffs",
    body: "Stop eating and drinking ~3 hours before bed to avoid bathroom wakeups and elevated heart rate. Cut caffeine/stimulants at least 10 hours before bed, and skip alcohol or weed as sleep aids.",
  },
  {
    id: "dehydration-rebound",
    topic: "scale",
    chapterId: "scale-mastery",
    videoNum: "#22",
    title: "Watch out for the Day-2 dehydration rebound spike",
    body: "Overeat while dehydrated and the scale can drop Day 1 — then jump Day 2 right when you get back on plan and rehydrate as glycogen pulls water in. Recognize it as water math, not fat gain.",
  },
  {
    id: "work-capacity-tdee",
    topic: "metabolism",
    chapterId: "metabolism",
    videoNum: "#21",
    title: "Build a high metabolism by raising work capacity, not hacks",
    body: "Extra muscle adds modest resting burn (>20 lb ≈ a couple hundred kcal/day), but heavier lift volume load (sets × reps × weight) plus real conditioning can swing daily TDEE by 600–1,000+ kcal.",
    quote: "A build phase is a long-term metabolic investment.",
  },
  {
    id: "protein-ideal-weight",
    topic: "satiety",
    chapterId: "macros-foods",
    videoNum: "#16",
    title: "Set protein once at 1 g/lb of ideal lean-jacked weight",
    body: "0.8 g/lb is an average floor in a well-fed state. Setting protein at ~1 g/lb of your future lean target weight gives a deficit safety margin, higher TEF, better satiety, and a set-and-forget anchor.",
  },
  {
    id: "cucumber-method",
    topic: "satiety",
    chapterId: "macros-foods",
    videoNum: "#08",
    title: "Use the 400 g cucumber (or pickle) volume anchor",
    body: "High-volume produce lets you go to bed genuinely full even deep in a cut. 400 g of cucumber, pickles, zucchini, or carrots adds huge stomach volume for minimal calories.",
  },
  {
    id: "event-game-plan",
    topic: "satiety",
    chapterId: "diet-fatigue",
    videoNum: "#09",
    title: "Bring a 3-part game plan to social meals — not a food scale",
    body: "1) Bank a modest buffer of calories beforehand (never so steep it feels restrictive). 2) Decide your exact choices before arriving. 3) Know your exact return-to-plan meal right after.",
  },
  {
    id: "reactive-deloads",
    topic: "training",
    chapterId: "training-recovery",
    videoNum: "#17",
    title: "Take reactive rest days, not mandatory scheduled deloads",
    body: "If you need a full deload week every 8 weeks, baseline volume is exceeding your recovery window. Take 1–3 reactive days off when multi-week lifts stall, RPE spikes, or tendons nag — and trim base load if it happens often.",
  },
  {
    id: "wearable-nocebo",
    topic: "training",
    chapterId: "training-recovery",
    videoNum: "#17",
    title: "Don't let a wearable readiness score nocebo your workout",
    body: "Daily HRV/sleep scores can trick you into feeling wrecked on mornings you actually slept fine. Use wearables only as 6-month trend context; trust multi-week lift trends, RPE, soreness, and how you actually feel.",
  },
  {
    id: "sleep-delusion",
    topic: "sleep",
    chapterId: "sleep",
    videoNum: "#13",
    title: "Don't feed the sleep-deprivation delusion",
    body: "Sleeping 6 hours convinces your brain you 'run fine on less.' When you bump up to 8 hours, feeling MORE tired at first means your body is catching up to reality — push through until the debt clears.",
  },
  {
    id: "numbers-before-intuition",
    topic: "building",
    chapterId: "building-hormones",
    videoNum: "#23",
    title: "Earn intuition through months of strict numbers first",
    body: "Your default intuition is usually what created the physique you're trying to change. Calibrate strictly with logged data for months/years before ever loosening up into intuitive eating.",
  },
  {
    id: "zero-cal-spray-trap",
    topic: "scale",
    chapterId: "tracking-audit",
    videoNum: "#06",
    title: "'Zero-calorie' oil sprays aren't zero calories",
    body: "Labeling rules let anything under 5 kcal per tiny 1/4-second spray print '0 kcal' — and food labels allow ±20% variance. Heavy oil spraying, sauces, and coffee creamer quietly stall cuts.",
  },
  {
    id: "beginner-jail",
    topic: "mindset",
    chapterId: "mindsets",
    videoNum: "#11",
    title: "80% nutrition / 20% exercise expires after the beginner stage",
    body: "Escape beginner jail by fixing sleep, hydration, stress, expectations, base nutrition, and gym consistency. At intermediate and advanced stages, training craft and recovery management become the real bottlenecks.",
  },
  {
    id: "insulin-sensitivity",
    topic: "metabolism",
    chapterId: "metabolism",
    videoNum: "#10",
    title: "Earn insulin sensitivity by getting lean, muscular, and active",
    body: "Cause and effect runs leanness → insulin sensitivity, not the other way around. Stay lean, carry muscle, and train hard so extra carbs fuel next-day gym PRs instead of sluggishness.",
  },
  {
    id: "lifestyle-precedes-hormones",
    topic: "sleep",
    chapterId: "building-hormones",
    videoNum: "#27",
    title: "Lifestyle determines hormones — not the reverse",
    body: "Before chasing biohacks or supplements, stack the real pyramid from the bottom up: 8h actual sleep, real micronutrient-rich whole foods, 3–5× intense lifting, vigorous cardio, real-world goals, and visible tracked progress.",
  },
  {
    id: "three-years-consistency",
    topic: "mindset",
    chapterId: "mindsets",
    videoNum: "#15",
    title: "Measure consistency in years, not 3-week bursts",
    body: "Most people white-knuckle targets for 3 weeks and quit. Elite natural physiques are built by repeatable boring meals, daily morning weigh-ins, and hard training stacked for 3+ years straight.",
    quote: "Boring, but true.",
  },
];

// Deterministic non-repeating daily order (coprime stride spreads topics across adjacent days).
const STRIDE = 7; // gcd(7, 45) === 1

export function dailyTip(today, offset = 0) {
  const n = DAILY_TIPS.length;
  const base = ((dayNumber(today) % n) + n) % n;
  const pos = (((base + offset) % n) + n) % n;
  const idx = (pos * STRIDE) % n;
  const tip = DAILY_TIPS[idx];
  return { tip, index: pos + 1, total: n, topicLabel: topicLabel(tip.topic) };
}

// ---------- 12 structured study chapters (full review notes) ----------

export const CHAPTERS = [
  {
    id: "mindsets",
    topic: "mindset",
    title: "Core Mindsets & Philosophy",
    summary: "Root-cause thinking, radical self-accountability, routine design over willpower, and the long game.",
    tldr: ["85 / 10 / 5 rule", "Root cause > symptom", "3 years > 3 weeks", "Routine > willpower"],
    sections: [
      {
        heading: "Root Causes, Not Symptoms (#09, #18, #21, #27)",
        items: [
          "Binging, weekend blow-ups, diet fatigue, 'broken metabolism,' low testosterone, and restless sleep are symptoms of broken upstream systems.",
          "Fighting a symptom with willpower in the moment fails. Fix deficit size, meal timing, food volume, sleep, or life stress and the symptom vanishes.",
        ],
      },
      {
        heading: "The 85 / 10 / 5 Rule & Motivation → Discipline (#04, #09)",
        items: [
          "Roughly 85% try/watch fitness content and never get fit; 10% get fit and relapse; only ~5% stay elite for life.",
          "Flips 'discipline > motivation': real discipline exists because your internal urgency makes the goal a must ('bloodline vs. inconvenience'), not a casual preference.",
          "Staying lean is a completely different skill set than getting lean — that's why the 10% relapse.",
        ],
      },
      {
        heading: "Inverse Ego, Accountability & Comparison (#04, #07, #16)",
        items: [
          "Effort ≠ required action: outcomes don't care how hard you feel you're trying, only whether you execute what's necessary.",
          "Fit vs. Unfit Paradox: tell an unfit person they're fat and they're offended; tell a fit person and they'll agree or laugh. 'Your physique doesn't lie. You lie.'",
          "Compare upward to who you could be with productive self-talk ('lock in, be better'), never toxic self-worth attacks — and keep healthy boundaries against going too far.",
          "Physics over cope: audit execution and tracking before blaming hormones, metabolism, or changing the plan.",
        ],
      },
      {
        heading: "Routine Design, Beginner Jail & Social Hygiene (#11, #14, #15, #23)",
        items: [
          "High-leverage routine swaps beat willpower (e.g., walking pad under standing desk = 5k–7k steps during 3h work, saving 1 hr/day).",
          "Escape Beginner Jail: '80% nutrition / 20% exercise' only holds for beginners. Stage 1 = fix sleep/water/stress, expectations, base nutrition, consistency. Stage 2 = tracking cadences, meal composition/window/peri-workout macros, better training. Stage 3 = refine training craft yearly, manage recovery, automate habits.",
          "No diets with names (keto, carnivore, IF as a religion). One lifestyle adjusted to your current phase.",
          "Nod and Smile Method: never debate fitness with gen pop ('you can't teach a pig to fly'). Let results speak.",
        ],
      },
    ],
    callout: "The more you can rely on a dialed-in routine, the less you have to rely on willpower.",
  },
  {
    id: "periodization",
    topic: "building",
    title: "Periodization: Get Lean Once, Bulk Slow, Cut Fast",
    summary: "How the top 1% escape perpetual yo-yo dieting by cycling long lean builds with crisp cuts.",
    tldr: ["Cut floor: 8–12% M / 18–22% F", "Build cap: 15–18% M / 25–28% F", "75–87.5% time building", "FFMI: 24+ M / 21+ F"],
    sections: [
      {
        heading: "Get Lean Once & The Love Handles Veto (#02)",
        items: [
          "Finish one real cut to baseline leanness (8–10% BF men / 18–20% BF women) before ever starting a build phase.",
          "Love Handles Veto: even if you feel small or tired of cutting, if you still have love handles, the job is not finished.",
          "Paying your dues once teaches satiety, hunger control, and tracking precision — making every future cut easier.",
        ],
      },
      {
        heading: "Lifetime Split: Cutting vs. Building (#23, #24)",
        items: [
          "Spend 3/4 to 7/8 of your fitness timeline well-fed building (7.5–8.75 years out of 10) and only 1/8 to 1/4 cutting.",
          "'Cut Fast' means don't drag cuts out with weekend cheats (≤3 months once lean, 3–6 mo max) — NOT crash dieting.",
          "Cuts reveal what you built (and what you lack); they don't build the physique. Stop chasing 'another 5 lb' when muscle is the bottleneck.",
          "Recomposition isn't an alternative phase to cutting — always aim to recomp across cuts, maintenance, and builds (#16).",
        ],
      },
      {
        heading: "Cycle-Over-Cycle Progression & FFMI (#23, #24)",
        items: [
          "Each cut should finish heavier at the same or lower body fat % (Jon's arc: 190 → 200 → 205 → 201 leanest ever → targeting 205–210 lb).",
          "Natural elite benchmark: 24+ FFMI (men) / 21+ FFMI (women) at low body fat ≈ top ~5% physique worldwide.",
        ],
      },
    ],
    callout: "Cuts show what you've built — and in other words, what you lack.",
  },
  {
    id: "cutting",
    topic: "cutting",
    title: "The Cutting Blueprint & 3×15 lb Staircase",
    summary: "Exact setup, weekly pace, escalating accuracy stages, bi-weekly adjustments, refeeds, and reversing out.",
    tldr: ["0.5–1.0% BW/wk", "Start −250 kcal (or 20–30%)", "3 adjustment levers", "6-wk reverse out"],
    sections: [
      {
        heading: "Setup & Pace (#01, #16, #19)",
        items: [
          "Find TDEE: ideally track current intake + daily weight for 2–4 weeks first (catches logging errors early), or start from a TDEE estimate and steer via weekly scale trends.",
          "Starting deficit: conservative −250 kcal/day protects Energy Availability & TDEE (#16), or 20–30% below maintenance upfront (#01) — never slash 20–30% a second time.",
          "Rate of loss: 0.5–1.0% BW/week averaged across 1 and 4+ weeks (closer to 0.4–0.5% maximizes muscle retention and near-zero fatigue). Slower beats faster.",
          "No arbitrary 12-week cap: cut as long as needed to reach 10–12% M / 18–22% F (beginners aim for upper end).",
        ],
      },
      {
        heading: "The 3×15 lb Staircase — Exponential Difficulty (#05, #20)",
        items: [
          "Stage 1 (First ~15 lb): ~80% accuracy & consistency; cheats tolerated; low fatigue; shakes/bars still work.",
          "Stage 2 (Second ~15 lb): ~90% accuracy & consistency; drop cups/tbsp and weigh in grams; hunger starts; strength may dip 1–2 reps (check relative strength).",
          "Stage 3 (Final ~15 lb / Truly Lean): 95–100% gram-level accuracy; virtually zero off-plan meals; high-volume whole foods & tight eating window mandatory.",
          "Going from 8% → 5% BF is a completely different world from 20% → 17% BF.",
        ],
      },
      {
        heading: "Bi-Weekly Adjustments, Refeeds & Reversing Out (#01, #05, #21)",
        items: [
          "Every 1–2 weeks (only after auditing tracking & execution!), nudge 1 of 3 levers: calories down slightly, cardio up (+5 min / +50 machine kcal / +1 session), or steps up (+2.5k–5k).",
          "Refeed 1× every 1–2 weeks at maintenance (or slightly above) when fatigue, hunger, poor sleep, or dropping reps stack up.",
          "Reverse out over ~6 weeks post-cut to recover +500 to +1,000 kcal/day back to maintenance while keeping Stage-3 food habits — staying lean suddenly feels abundant.",
        ],
      },
    ],
    callout: "Slow is smooth, and smooth is fast.",
  },
  {
    id: "macros-foods",
    topic: "satiety",
    title: "Macros, Satiety & Jon's Real Fridge",
    summary: "Macro formulas, hormonal floors, peri-workout timing, top satiety swaps, and bi-weekly grocery staples.",
    tldr: ["Protein: 1 g/lb goal lean wt", "Fat: 20–30% (≥50 g floor)", "3+ fruit · 5+ veg · ~80 g fiber", "1 L jug × 3/day"],
    sections: [
      {
        heading: "3-Layer Hierarchy & Exact Macro Math (#01, #16, #18)",
        items: [
          "Calories = weight change · Macros = how you look · Micronutrients & food quality = how you feel.",
          "Protein ('set & forget'): 1.0 g/lb of ideal future lean-jacked weight (23 FFMI @ 12% M / 20% F). Beats the 0.8 g/lb well-fed floor for deficit retention, TEF, and satiety.",
          "Fat: 20–30% of calories (closer to 20% late cut; typically 50–70 g/day). Hard floor ~50 g/day — dipping well below risks a delayed ~3-month hormonal crash.",
          "Carbs ('carb-maxing'): 100% of remaining calories after protein & fat for maximum training fuel.",
          "Keep daily macros steady — swinging 60 g ↔ 120 g fat day-to-day destabilizes hunger and energy.",
        ],
      },
      {
        heading: "Peri-Workout Timing, Window & Hydration (#16, #18, #20)",
        items: [
          "Pre-workout: high carb, mod-low protein, LOW fat (never 20–40 g fat pre-lift). Post-workout: high carb, high protein, LOW fat.",
          "Avoid fasted lifting on a cut; if forced to train early fasted, use intra-workout carb powder + EAAs.",
          "Compress eating window (15h → ~8–10h) and shift 6 small snacks → 3 big meals late in a cut.",
          "Hydration system: finish a 1 L jug 3×/day (3 L outside workouts; adjust 2–4 L for body size).",
        ],
      },
      {
        heading: "High-Satiety Swaps & GOAT Produce (#08, #16, #18, #20)",
        items: [
          "Rice / pasta → Potatoes (~300% higher satiety index — white, russet, or Japanese sweet).",
          "Oats / bread → Fruits (#1 GOAT: Pears — 2 pears / 400 g ≈ 200–220 kcal; S-tier: apples, mangoes, bananas, kiwis).",
          "Volume Veg Methods: 400 g cucumber in one sitting (or pickles), plus zucchini & carrot methods.",
          "Lean swaps: chicken thigh → breast, ground beef → turkey, salmon → tilapia (deep cut), shakes/bars → whole foods.",
        ],
      },
      {
        heading: "Jon's Bi-Weekly Fridge, Freezer & Pantry System (#03)",
        items: [
          "Daily base (~80 g fiber, ≥6 fruit): ≥2 whole eggs + ~1 carton liquid egg whites w/ pre-chopped red onions; 8.5 oz cooked chicken breast (batch-cooked bi-weekly, extras frozen in cooking juices so reheated = fresh); russet potatoes; Greek yogurt + Nature's Path Multigrain (10 g fiber) + honey pre-workout; 1% milk.",
          "Freezer: chicken in juices, salmon, high-fiber bread loaves (audits ingredients & fiber, ignores 'organic'), Normandy blend veggies, frozen raspberries (daily) & strawberries.",
          "Backup: RXBARs (cleanest bar, though 'natural flavor' isn't truly natural). Zero energy drinks; rare protein shakes.",
        ],
      },
    ],
    callout: "Protein powder is chocolate-flavored, not chicken-breast-flavored, for a reason — companies profit when you stay hungry.",
  },
  {
    id: "diet-fatigue",
    topic: "satiety",
    title: "Diet Fatigue & Binging Root-Cause Playbook",
    summary: "The 10 causes of diet fatigue, 7 causes of binging, social event game plans, and the pre-binge circuit breaker.",
    tldr: ["10 fatigue levers", "7 binge root causes", "3-part event plan", "Pear + 500 mL water"],
    sections: [
      {
        heading: "The 10 Root Causes of Diet Fatigue (#18)",
        items: [
          "1) Deficit too aggressive · 2) Low protein or volatile daily macros · 3) Eating window too wide (15h → ~8–10h).",
          "4) Poor food selection (morning shakes/bars, rice/pasta) · 5) High fat pre-workout / poor carb timing.",
          "6) High life stress · 7) Excessive training load / poor recovery · 8) Poor or inconsistent sleep.",
          "9) Low produce (<3 fruit / <5 veg) · 10) Poor hydration (<3 L/day).",
        ],
      },
      {
        heading: "The 7 Root Causes of Binging & Fixes (#09)",
        items: [
          "Hard food avoidance → satisfy cravings selectively inside macros. Crash deficit → step back toward maintenance.",
          "Palate desensitization paradox: daily candy-flavored bars/shakes/sweet treats fuel constant food noise → whole foods resensitize your palate.",
          "Broken meal timing: Jon fixed his own 2-month overeating streak overnight by moving his workout so his first meal wasn't pushed too late.",
          "Trigger hours (gaming/doom-scrolling) → replace with gym. Hostile food-centric social circle → protect boundaries or change environment.",
        ],
      },
      {
        heading: "Event Game Plan & Pre-Binge Circuit Breaker (#09)",
        items: [
          "3-Part Event Plan (no food scale at dinner): (a) modestly bank calories beforehand, (b) pre-decide exact choices (e.g., pizza or 2 donuts), (c) lock your next meal back on plan.",
          "Circuit Breaker: Give yourself 100% permission to binge ONLY AFTER eating 1–2 pears (~200 g each) and chugging 500 mL of water.",
        ],
      },
    ],
    callout: "Weekend blow-ups are rarely a discipline problem — they're unmanaged diet fatigue.",
  },
  {
    id: "tracking-audit",
    topic: "scale",
    title: "Calorie Tracking Accuracy Audit (6-Point Checklist)",
    summary: "Run this twice a year and immediately whenever 'the math isn't mathing' before cutting calories.",
    tldr: ["Raw = cooked match", "Kill tbsp & cups", "Oil sprays ≠ 0 kcal", "Log 7 of 7 days"],
    sections: [
      {
        heading: "The 6 Hidden Leaks (#06, #16)",
        items: [
          "1. Raw vs. Cooked Mismatch: logging cooked meat under a raw database entry creates a ~300+ kcal/day error on one food alone.",
          "2. Cooking Oils, Sauces & '0-Cal' Sprays: <5 kcal per 1/4-sec spray legally prints '0 kcal' (and labels allow ±20% variance).",
          "3. Grams Only: tablespoons ('a joke' — PB is easily 2×–3× labeled grams) and cups ('brutal') ruin precision.",
          "4. Weigh Produce: weigh fruits and veggies ('weigh the banana').",
          "5. Liquid Additives: log coffee milk, creamers, syrups, and every drink add-in.",
          "6. All 7 Days Logged: 2 untracked 4,500 kcal weekend days completely erase 5 dialed 2,100 kcal weekdays.",
        ],
      },
    ],
    callout: "Never assume a broken metabolism before running a ruthless 6-point tracking audit.",
  },
  {
    id: "scale-mastery",
    topic: "scale",
    title: "Scale Mastery & The 5 Key Physique Metrics",
    summary: "How to read trends vs. noise, all 8 causes of weight spikes, and how to detach emotionally from daily numbers.",
    tldr: ["7/7 AM dry weight", "7d avg + 4-wk %/wk", "±0.4–1.2 lb = noise", "3 days ≠ trend"],
    sections: [
      {
        heading: "The 5 Key Metrics & Proper Cadences (#16, #19, #22)",
        items: [
          "1) Daily morning dry weight → 7-day average & 4-week % BW/wk rate (fastest feedback loop). 2) Daily nutrition. 3) Every workout. 4) Body measurements every 4 weeks. 5) Progress photos every 4 weeks.",
          "Protocol: every morning (7/7), flat hard floor, post-restroom, pre-food/water. Spend your first 4 weeks just locking daily weigh-ins before adjusting.",
          "50/50 Rule: fitness is 50% numbers (averages, macros, lifts) and 50% intangibles (sleep, mood, recovery, energy, stress).",
        ],
      },
      {
        heading: "Fluctuation Physics & 8 Concrete Causes (#16, #22)",
        items: [
          "90–99% of day-to-day swings (±0.4–1.2 lb) are water, glycogen, and gut volume. Dropping every single day for 2 straight weeks is a crash-diet red flag.",
          "4 lb of pure fat takes ~14,000 kcal over maintenance (and food/water mass would spike the scale 10+ lb). Yet fat still adds by the gram (+300 kcal ≈ ~10 g).",
          "8 Causes: (1) intake/output swing, (2) higher/late carbs pulling water, (3) Day-2 dehydration rebound after hydrating back on plan, (4) travel (+3 kg to +10 lb purely water/stress), (5) cortisol/stress, (6) menstrual cycle (compare cycle-to-cycle), (7) 1-week training pause dumping muscle glycogen/water, (8) any major routine shift.",
          "1-month chart = jagged sawtooth; 3-month chart = smooth trend. 3 days is never a trend.",
        ],
      },
      {
        heading: "Detachment & Mental Tricks (#22)",
        items: [
          "Avoid 3 fatal pitfalls: scale attachment (both negative spiraling and toxic-happy starving), arbitrary weight ego, and reading numbers without context.",
          "Over-Guess Trick: after an off-plan meal, guess high ('probably +5 lb tomorrow') — step on, see +3 lb, laugh it off.",
        ],
      },
    ],
    callout: "Detaching from the scale is not ditching the scale — avoiding it means it still has you in a chokehold.",
  },
  {
    id: "metabolism",
    topic: "metabolism",
    title: "Metabolism (TDEE) & Insulin Sensitivity",
    summary: "TDEE anatomy, breaking the vicious cycle, the 3-tier lever system, and turning carbs into a superpower.",
    tldr: ["BMR > NEAT > EAT > TEF", "Measure ≥2 wks as range", "8.5k → 10k → 15k steps", "Leanness → sensitivity"],
    sections: [
      {
        heading: "TDEE Components & Cycles (#21)",
        items: [
          "TDEE = BMR (organ baseline) + NEAT (lifestyle movement) + EAT (intentional lifting/cardio/Zone 2 walks) + TEF (digestion — protein highest, fat lowest, whole foods > processed).",
          "Track calories + daily weight for ≥2 weeks to find your empirical TDEE range.",
          "Vicious Cycle: slashing calories (~1,600 M / ~1,200 F) crushes NEAT, EAT, TEF, and hormones. Virtuous Cycle: train hard → fuel recovery → build work capacity → stay lean on high food.",
        ],
      },
      {
        heading: "The 3-Tier Metabolic Levers (#21)",
        items: [
          "1. Active (Training): progressively overload both lifting and cardio.",
          "2. Semi-Passive (NEAT): bump 8.5k → 10k → 15k+ steps via automatic habits (far parking, stairs, walking errands, under-desk walking pad, active hobbies).",
          "3. Passive (Muscle & Work Capacity): >20 lb of muscle adds ~200 kcal/day BMR, but higher lift volume load (sets × reps × weight) + conditioning drives a massive 600–1,000+ kcal/day swing (Jon: 3,800–4,200 kcal w/ boxing & runs vs 2,900–3,200 kcal lifting only).",
        ],
      },
      {
        heading: "Insulin Sensitivity (#10)",
        items: [
          "Earned via 3 pillars: (1) get & stay lean, (2) build muscle mass, (3) train hard & stay active.",
          "Turns occasional carb surpluses into next-day gym PRs — though chronic overeating still adds fat and erases the edge.",
        ],
      },
    ],
    callout: "People think bad hormones put them in the vicious cycle — in reality, the vicious cycle wrecked their hormones.",
  },
  {
    id: "training-recovery",
    topic: "training",
    title: "Hypertrophy Science & The Recovery Window",
    summary: "Mechanical tension over soreness, protecting tendons, Scenarios A/B/C, reactive deloads, and recovery fads.",
    tldr: ["0–2 RIR · 6–15 reps", "Tension > damage", "King = doing less", "Reactive deloads only"],
    sections: [
      {
        heading: "Hypertrophy Mechanics & Training Basics (#01, #26)",
        items: [
          "Mechanical tension (mTOR → effective reps per set & per week) is the primary driver of growth.",
          "Minimize muscle damage/soreness: body treats damage like an injury and burns calories/protein/sleep repairing back to baseline before adding new muscle.",
          "Metabolic stress (pump/burn) doesn't grow muscle alone, but lets you use joint-friendly higher reps while keeping tension high.",
          "Prescription: lift 2–6×/wk (typically 3–5×, 45–60 min), 0–2 RIR, 6–15 reps, standardized form, film sets. Tendons have low blood flow and recover far slower than muscles (#17).",
        ],
      },
      {
        heading: "The Recovery Window — Scenarios A, B & C (#17)",
        items: [
          "Total Load = Life Stress + Training Stress. Hidden stressors (NOT free recovery): 20k–30k steps, cardio, long static stretching, deep-tissue massage, foam rolling, rehab, cupping.",
          "Scenario A (low life stress, great sleep): push hard. Scenario B (elevated life stress): slide volume down toward Minimum Effective Dose (MED). Scenario C (deficit + chronic stress/kid/poor sleep shrinks window 50%+): forcing Scenario A volume causes injuries and muscle loss.",
          "Advanced Lifter Paradox: higher stimulus per set often means FEWER days/sets (Jon dropping 5 → 4 days/wk, or 3×45 min in high-stress seasons).",
        ],
      },
      {
        heading: "Deloads, Proxies, Wearables & Fads (#17)",
        items: [
          "Reactive deloads only (1–3 days off when fatigue hits) — skip rigid 'every 8 weeks' timers.",
          "Real recovery proxies: multi-week lift & cardio progression, unusual soreness, waking run-down, spiking RPE, scale noise, tendon tweaks, rising diet fatigue.",
          "Wearables: daily scores cause nocebo; use only as 6-month trends. Cold plunges blunt MPS post-lift. Sauna is fine occasionally (≤2×/mo) but depletes electrolytes.",
        ],
      },
    ],
    callout: "You chase stimulus in the gym, not numbers — progressive overload is the evidence of past adaptation.",
  },
  {
    id: "cardio",
    topic: "cardio",
    title: "Cardio & VO2max (MED + Year-Round System)",
    summary: "Minimum Effective Dose cardio for VO2max, lifting recovery, and health without killing leg gains.",
    tldr: ["≥2–3×/wk year-round", "2× HIIT ≤8m Z4–5", "Post-lift or ≥6h split", "Track machine kcal/min"],
    sections: [
      {
        heading: "Intensity Zones & Myths (#25)",
        items: [
          "% HR Max: <50% below threshold · 50–70% Light · 70–80% Moderate · ≥80% Hard.",
          "Fat-burning zone myth: low intensity burns more circulating fatty acids in the moment, NOT more stored body fat. Deficit drives fat loss; harder cardio burns up to ~2× calories per minute.",
          "Fasted vs. fed doesn't matter for 99%+ of people — pick convenience.",
        ],
      },
      {
        heading: "MED Protocol, Timing & Overload (#12, #23, #25)",
        items: [
          "Timing: right after lifting (most practical) OR ≥6 hours separate — never right before lifting.",
          "MED mix: 2×/wk HIIT (≤8 min, Zone 4–5 on low-impact rower/assault bike — e.g., 2,000 m rower: 250 m on / 250 m off) + Zone 3 MISS (5–10+ min Stairmaster/incline walk) + optional LISS bike post-leg day.",
          "Standardize by machine calories (start 100 kcal or 10 min; e.g., 150 kcal) and overload pace (10:00 → 9:45) instead of endless boring time.",
          "Steps ≠ cardio (walking won't build VO2max), though cardio steps count toward daily steps. Keep high-impact running short/limited to protect leg hypertrophy.",
        ],
      },
    ],
    callout: "People don't hate cardio — they hate untracked boring hours just to burn 120 calories.",
  },
  {
    id: "sleep",
    topic: "sleep",
    title: "Complete Sleep Masterclass",
    summary: "Sleep tiers, bedtime math, room setup, cutoffs, Brain Dump, 3-shower protocol, and edge cases.",
    tldr: ["Target: 8–9h actual", "Bedtime − 30m = sleep", "3h food · 10h stim cutoff", "Anchor 1 side 7d/wk"],
    sections: [
      {
        heading: "Tiers & Bedtime Math (#13)",
        items: [
          "Actual sleep ≈ Time in bed − 30 min (budget 8.5–9h in bed for 8h actual sleep).",
          "<6h = Cooked · 6–7h = Mid · 7–8h = Decent · 8–9h = Dialed · >9h regularly = Overkill (efficiency drops).",
          "Delusion Paradox: chronic 6h sleep tricks you into thinking you need less. Feeling MORE tired when bumping 6h → 8h is your brain catching up to reality — don't retreat.",
        ],
      },
      {
        heading: "The 8-Part Sleep Protocol (#13)",
        items: [
          "1) Anchor ≥1 side 7d/wk (Jon locks 6:00 AM wake daily, even after a 4h night).",
          "2) Cold, dark (blackout curtains, zero screens/lights), quiet (earplugs if needed).",
          "3) 3-hour food & drink cutoff (stops bathroom wakeups & elevated HR).",
          "4) ≥10-hour stimulant cutoff (non-stim pre-workout if lifting late). 5) No alcohol or weed pre-bed.",
          "6) Cut pre-bed cortisol/screens; wind down by reading. 7) Nightly/weekly Brain Dump clears mental RAM (<2 min sleep latency).",
          "8) 3-Shower Protocol: freezing cold on waking ('400 mg caffeine to the dome'), hygiene post-gym, warm shower pre-bed into cold room.",
        ],
      },
      {
        heading: "Edge Cases (#13)",
        items: [
          "Naps: less efficient than night sleep, but 6h night + 2h nap beats staying cooked at 6h.",
          "Unavoidable late workout: non-stim pre-workout, NEVER skip post-workout food — keep it lighter: high protein, moderate carb, low fat.",
        ],
      },
    ],
    callout: "Fix your sleep, fix your life — sleep is the cornerstone habit everything else rides on.",
  },
  {
    id: "building-hormones",
    topic: "building",
    title: "Lean Building (12–36 Mo) & Natural Testosterone Pyramid",
    summary: "Slow-build setup, Jon's 5-day split, calibration before intuition, and the 8-tier testosterone hierarchy.",
    tldr: ["0–0.5%/mo adv · ≤1.5% nov", "Surplus via carbs", "8-tier T pyramid", "Sleep + micros first"],
    sections: [
      {
        heading: "Lean Build Blueprint (#23, #24)",
        items: [
          "Duration: 12–36 months (Jon's live build: 12–24 mo from ~200 lb @ 10–11% BF toward 210+ lb / 24+ FFMI, cap ≤15% BF).",
          "Monthly scale gain: 0–0.5%/mo (advanced, some flat months) · 0.5–1.0%/mo (intermediate) · up to 1.5%/mo (novice). Pull back immediately if rate spikes.",
          "Build macros: lock protein (1 g/lb future target), keep fat at hormonal floor (60–70 g), put all surplus into carbs (Jon: 500–600 g) with 90%+ whole foods.",
          "Jon's 5-day split: Upper / Lower / Rest / Upper / Lower / Upper / Rest (hybrids: U/L/R/Arnold or U/L/R/PPL/R). Steps: 8–10k lift days, 10–12k rest days.",
          "Calibration → Autopilot: track strictly for 1–2 months to calibrate lifts & repeatable meals; beginners/intermediates must stay numbers-first.",
        ],
      },
      {
        heading: "Natural Testosterone — 8-Tier Root-Cause Pyramid (#27)",
        items: [
          "1. Sleep (Base): 8h actual (~9h in bed) — 6h → 8h is exponential.",
          "2. Whole Foods & Micros: real veg, fruit, lean protein (B-vitamins, folate, zinc, Mg, K, Vit A/C/E + sunlight Vit D); ditch macro-gaming bars/cakes.",
          "3. Intense Resistance Training: 3–5×/wk, ~1 hr, high intensity.",
          "4. Vigorous Cardio: raises cardiovascular capacity & improves blood lipids.",
          "5. Real-World Competition & Hierarchy: career, sport, business, community (video games crush T and don't count).",
          "6. Tracked Meaningful Progress: visible forward momentum triggers dopamine + testosterone upward loop.",
          "7. Stress Management: embrace productive stress, cut pointless rumination.",
          "8. Extras (Last): cold showers, NoFap, supplements — pointless without Tiers 1–7.",
        ],
      },
    ],
    callout: "Lifestyle determines your hormones — master Tiers 1–7 before touching any biohack.",
  },
];

// ---------- All 27 source videos (quick-reference catalog) ----------

export const VIDEOS = [
  { num: "01", id: "7416002047700471045", topic: "cutting", duration: "9m 50s", title: "Complete Cut Blueprint (How to Cut)", url: "https://www.tiktok.com/@jmangofit/video/7416002047700471045", takeaway: "20–30% starting deficit, 1 g/lb goal protein, 20–30% fat, 0.5–1% BW/wk, 0–2 RIR lifting, 10k steps, bi-weekly 3-lever tweaks, refeeds, finish 8–12% M / 18–22% F." },
  { num: "02", id: "7403765806250691845", topic: "cutting", duration: "4m 57s", title: "Get Lean Once & Never Get Fat Again", url: "https://www.tiktok.com/@jmangofit/video/7403765806250691845", takeaway: "Cut to 8–10% M / 18–20% F once before bulking. Love Handles Veto: never bulk with love handles. Cap future builds at 17–18% M / 27–28% F." },
  { num: "03", id: "7721425916471217428", topic: "satiety", duration: "9m 32s", title: "Full Fridge, Freezer & Pantry Tour", url: "https://www.tiktok.com/@jmangofit/video/7721425916471217428", takeaway: "~80 g fiber & ≥6 fruit daily via bi-weekly Costco staples: eggs/egg whites + red onions, 8.5 oz chicken frozen in juices, russet potatoes, Greek yogurt + multigrain + honey, frozen berries/veg." },
  { num: "04", id: "7721105349553491252", topic: "mindset", duration: "7m 00s", title: "The 85 / 10 / 5 Rule (Why Only 5% Stay Elite)", url: "https://www.tiktok.com/@jmangofit/video/7721105349553491252", takeaway: "Deep urgency creates discipline; humility & required action beat effort-cope; staying lean is a separate skill compounded over decades." },
  { num: "05", id: "7721095249027763476", topic: "cutting", duration: "7m 58s", title: "The Leaner You Get, The Harder It Gets (3×15 lb)", url: "https://www.tiktok.com/@jmangofit/video/7721095249027763476", takeaway: "Accuracy & consistency must climb 80% → 90% (grams) → 95–100% across each 15 lb lost; reversing out restores +500–1,000 kcal/day." },
  { num: "06", id: "7719948647084952884", topic: "scale", duration: "7m 57s", title: "Calorie Tracking Accuracy Audit", url: "https://www.tiktok.com/@jmangofit/video/7719948647084952884", takeaway: "6-point audit: raw vs cooked match, oil/spray loophole, grams only (no tbsp/cups), weigh produce, coffee additives, and 7/7 weekend coverage." },
  { num: "07", id: "7719946204171242772", topic: "mindset", duration: "4m 48s", title: "The Fit vs. Unfit Paradox & Accountability", url: "https://www.tiktok.com/@jmangofit/video/7719946204171242772", takeaway: "'Your physique doesn't lie. You lie.' Radical self-accountability and healthy upward comparison inspire locking in." },
  { num: "08", id: "7719632927981571348", topic: "satiety", duration: "6m 10s", title: "GOAT Fruits (Pears #1) & Cucumber Method", url: "https://www.tiktok.com/@jmangofit/video/7719632927981571348", takeaway: "Pears (#1 GOAT: 200 g/pear), apples, mangoes, bananas, kiwis + 400 g cucumber/pickles, zucchini, and carrot volume methods." },
  { num: "09", id: "7719235052781014293", topic: "satiety", duration: "10m 15s", title: "Fix the Root Issue: Binging & Overeating", url: "https://www.tiktok.com/@jmangofit/video/7719235052781014293", takeaway: "7 root causes (restriction, crash deficit, palate desensitization, late first meal, events, circle), 3-part event game plan, and pear + 500 mL water circuit breaker." },
  { num: "10", id: "7717373910261566740", topic: "metabolism", duration: "1m 29s", title: "Turn Carbs Into a Superpower (Insulin Sensitivity)", url: "https://www.tiktok.com/@jmangofit/video/7717373910261566740", takeaway: "Leanness + muscle + hard training build insulin sensitivity so carb surpluses fuel next-day PRs." },
  { num: "11", id: "7716971809496763666", topic: "mindset", duration: "1m 41s", title: "Get Out of Beginner Jail (3 Stages)", url: "https://www.tiktok.com/@jmangofit/video/7716971809496763666", takeaway: "80/20 nutrition/exercise only applies to beginners; intermediate = tracking + timing + training quality; advanced = craft + recovery + autopilot." },
  { num: "12", id: "7716637861671456006", topic: "cardio", duration: "1m 40s", title: "Minimum Effective Dose Cardio (VO2max)", url: "https://www.tiktok.com/@jmangofit/video/7716637861671456006", takeaway: "2×/wk ≤8 min Zone 4–5 HIIT post-lift + short Zone 3 work; track and progress output in fixed time like lifts." },
  { num: "13", id: "7715133136727969045", topic: "sleep", duration: "19m 54s", title: "Complete Sleep Masterclass", url: "https://www.tiktok.com/@jmangofit/video/7715133136727969045", takeaway: "Actual = bed − 30m (8–9h dialed), anchor 1 side 7d/wk, cold/dark/quiet, 3h food & 10h stim cutoffs, Brain Dump, 3-shower protocol, delusion paradox." },
  { num: "14", id: "7714034407186779400", topic: "mindset", duration: "1m 24s", title: "Change Your Routine, Change Your Life", url: "https://www.tiktok.com/@jmangofit/video/7714034407186779400", takeaway: "Walking pad under standing desk = 5k–7k effortless steps/morning & saves 1 hr/day. High-leverage routine tweaks beat willpower." },
  { num: "15", id: "7713255203088108821", topic: "mindset", duration: "1m 48s", title: "Boring But True (6 Unlearn / 6 Learn)", url: "https://www.tiktok.com/@jmangofit/video/7713255203088108821", takeaway: "Unlearn hyper-palatable IIFYM, debating gen pop, chasing soreness, reactive weigh-ins, and <8,500-step convenience; learn 3-year consistency & whole foods." },
  { num: "16", id: "7712526105588124980", topic: "cutting", duration: "28m 41s", title: "Nutrition-Focused Fat Loss Formula (6 Pillars)", url: "https://www.tiktok.com/@jmangofit/video/7712526105588124980", takeaway: "0.5–1% BW/wk (0.4% zero-fatigue), −250 kcal conservative start, 23-FFMI protein, ~50 g fat floor, 90% whole foods & exact swaps, execution before plan changes." },
  { num: "17", id: "7708085943592422677", topic: "training", duration: "35m 37s", title: "The Recovery Window (Most Overlooked Component)", url: "https://www.tiktok.com/@jmangofit/video/7708085943592422677", takeaway: "Scenarios A/B/C, hidden stressors, King of Recovery = doing less, reactive deloads, tendon protection, wearable nocebo, cold plunge blunts MPS, Advanced Paradox." },
  { num: "18", id: "7707387886940867861", topic: "satiety", duration: "9m 38s", title: "Diet Fatigue: 10 Root Causes & Fixes", url: "https://www.tiktok.com/@jmangofit/video/7707387886940867861", takeaway: "10 levers: deficit size, steady macros, ~8–10h window, potatoes (300% > rice), peri-workout low-fat carbs, stress, recovery, sleep, 5 veg/3 fruit, 3 L jug hydration." },
  { num: "19", id: "7706699234619313460", topic: "scale", duration: "6m 57s", title: "The 2 Must-Know Numbers (Weekly Avg + 4-Wk %)", url: "https://www.tiktok.com/@jmangofit/video/7706699234619313460", takeaway: "Track 7-day average + 4-week moving average in % BW/wk (0.5–1.0% cut target). Fitness is 50% numbers / 50% intangibles." },
  { num: "20", id: "7706696924258159892", topic: "cutting", duration: "7m 33s", title: "Why Cutting Gets Exponentially Harder", url: "https://www.tiktok.com/@jmangofit/video/7706696924258159892", takeaway: "8%→5% ≠ 20%→17%. Master 4 satiety levers: volume swaps, tighter eating window, 3 big meals vs 6 snacks, and peri-workout carbs." },
  { num: "21", id: "7700275822963297556", topic: "metabolism", duration: "26m 41s", title: "Keys to a High Metabolism (TDEE)", url: "https://www.tiktok.com/@jmangofit/video/7700275822963297556", takeaway: "BMR/NEAT/EAT/TEF, ≥2-wk empirical range, Active/Semi-Passive/Passive levers, work capacity drives 600–1,000+ kcal/day conditioning swings." },
  { num: "22", id: "7696559870937517333", topic: "scale", duration: "33m 03s", title: "Complete Scale Mastery & Detachment", url: "https://www.tiktok.com/@jmangofit/video/7696559870937517333", takeaway: "5 physique metrics, 7/7 AM dry weight, 90–99% water/glycogen swings, 8 fluctuation causes, 3 days ≠ trend, over-guess trick, Look/Feel/Perform > scale." },
  { num: "23", id: "7693951846351736084", topic: "building", duration: "27m 29s", title: "12–24 Month Full Lean Build Phase", url: "https://www.tiktok.com/@jmangofit/video/7693951846351736084", takeaway: "Target 24+ FFMI, ≤15% BF cap, 0–0.5%/mo adv rate, carb-heavy surplus + 60–70 g fat floor, 5-day U/L/R/U/L/U/R split, 5×/wk cardio, 1–2 mo calibration." },
  { num: "24", id: "7691355768263626004", topic: "building", duration: "26m 53s", title: "Bulk Slow, Cut Fast (Physique Periodization)", url: "https://www.tiktok.com/@jmangofit/video/7691355768263626004", takeaway: "Spend 75–87.5% of life building (12–36 mo) and ≤3 mo cutting; finish each cut heavier at equal/lower BF%; change environment to break yo-yo loops." },
  { num: "25", id: "7503948976547220741", topic: "cardio", duration: "21m 25s", title: "Cardio Fully Explained", url: "https://www.tiktok.com/@jmangofit/video/7503948976547220741", takeaway: "HR zones, fat-burning myth debunked, post-lift or ≥6h apart, standardize by machine calories & beat time, steps ≠ cardio, low- vs high-impact trade-offs." },
  { num: "26", id: "7266095315906776325", topic: "training", duration: "5m 33s", title: "The Truth About Muscle Growth", url: "https://www.tiktok.com/@jmangofit/video/7266095315906776325", takeaway: "Mechanical tension (effective reps) drives hypertrophy; excessive muscle damage/soreness steals recovery; metabolic stress aids joint-friendly reps." },
  { num: "27", id: "7262101547109158149", topic: "sleep", duration: "7m 04s", title: "Natural Testosterone 8-Tier Pyramid", url: "https://www.tiktok.com/@jmangofit/video/7262101547109158149", takeaway: "Lifestyle precedes hormones: 8h sleep, whole-food micros & sunlight, 3–5× intense lifting, vigorous cardio, real competition, tracked progress, stress, extras last." },
];

// ---------- search & filter helpers ----------

const norm = (s) => String(s ?? "").toLowerCase().trim();

export function filterChapters(topic = "all", query = "") {
  const q = norm(query);
  return CHAPTERS.filter((c) => {
    if (topic && topic !== "all" && c.topic !== topic) return false;
    if (!q) return true;
    const hay = [
      c.title,
      c.summary,
      c.callout,
      ...c.tldr,
      ...c.sections.flatMap((s) => [s.heading, ...s.items]),
    ].join(" ").toLowerCase();
    return hay.includes(q);
  });
}

export function filterVideos(topic = "all", query = "") {
  const q = norm(query);
  return VIDEOS.filter((v) => {
    if (topic && topic !== "all" && v.topic !== topic) return false;
    if (!q) return true;
    return `${v.num} ${v.title} ${v.takeaway} ${topicLabel(v.topic)}`.toLowerCase().includes(q);
  });
}
