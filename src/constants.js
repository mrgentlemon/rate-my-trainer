
const SPECIALTIES = [
  'General fitness',
  'Strength & powerlifting',
  'Bodybuilding & hypertrophy',
  'Weight loss',
  'Sports performance',
  'Mobility & injury rehab',
  'Seniors & active aging',
  'Pre/postnatal',
  'CrossFit & functional',
  'Yoga & Pilates',
  'Boxing & martial arts',
  'Online coaching',
];

const FORMATS = ['In-person 1:1', 'Semi-private', 'Small group', 'Online / remote'];

const DURATIONS = ['Under 1 month', '1–3 months', '3–6 months', '6–12 months', 'Over 1 year'];

const GOALS = [
  'Lose fat',
  'Build muscle',
  'Get stronger',
  'Sport performance',
  'Recover from injury',
  'General health',
  'Prep for an event',
];

// positive: true shows the tag in green, false in red.
const TAGS = [
  { name: 'Motivating', positive: true },
  { name: 'Knowledgeable', positive: true },
  { name: 'Great form cues', positive: true },
  { name: 'Custom programming', positive: true },
  { name: 'Injury-aware', positive: true },
  { name: 'Real results', positive: true },
  { name: 'Punctual', positive: true },
  { name: 'Clear communicator', positive: true },
  { name: 'Nutrition guidance', positive: true },
  { name: 'Tough but fair', positive: true },
  { name: 'Flexible scheduling', positive: true },
  { name: 'Cookie-cutter workouts', positive: false },
  { name: 'Distracted / on phone', positive: false },
  { name: 'Often late', positive: false },
  { name: 'Pushy sales', positive: false },
  { name: 'Ignores limitations', positive: false },
];
const TAG_NAMES = TAGS.map((t) => t.name);
const MAX_TAGS = 3;

const OVERALL_LABELS = { 1: 'Awful', 2: 'Poor', 3: 'OK', 4: 'Great', 5: 'Awesome' };
const KNOWLEDGE_LABELS = { 1: 'Lacking', 2: 'Shaky', 3: 'Solid', 4: 'Strong', 5: 'Expert' };
const INTENSITY_LABELS = { 1: 'Very easy', 2: 'Easy', 3: 'Moderate', 4: 'Tough', 5: 'Brutal' };

const REPORT_REASONS = [
  'Contains personal information',
  'Hateful, harassing or threatening',
  'Spam or advertising',
  'Fake, or written by the trainer or a competitor',
  'Not about this trainer',
  'Other',
];

const CONTACT_TOPICS = [
  'General question',
  'Remove or correct a trainer profile',
  'Report a problem with a review',
  'Advertising or partnership',
  'Privacy request',
  'Other',
];

export {
  SPECIALTIES,
  FORMATS,
  DURATIONS,
  GOALS,
  TAGS,
  TAG_NAMES,
  MAX_TAGS,
  OVERALL_LABELS,
  KNOWLEDGE_LABELS,
  INTENSITY_LABELS,
  REPORT_REASONS,
  CONTACT_TOPICS,
};

// Who runs the site. The name is the byline on guides (it matches the About page), and the
// trainer ID is their own profile, which carries a disclosure.
export const FOUNDER = { name: 'Taejun B.', trainerId: 1 };
