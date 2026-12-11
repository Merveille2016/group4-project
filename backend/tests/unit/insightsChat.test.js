const chat = require('../../services/insightsChat');
const { connectTestDb, clearTestDb, disconnectTestDb } = require('../helpers');
const { seedVisits, seedSignups, seedFields, seedSchools } = require('../trackingFixture');

beforeAll(connectTestDb);
afterEach(clearTestDb);
afterAll(disconnectTestDb);

describe('matchIntent', () => {
  test.each([
    ['Where do users get stuck?', 'stuck'],
    ['where are people having difficulty', 'stuck'],
    ['where do people get stuck logging in', 'login'],
    ['how is the site doing', 'overview'],
    ['how many visitors this week', 'overview'],
    ['are people failing to log in?', 'login'],
    ['login problems with the password', 'login'],
    ['how many people sign up', 'signup'],
    ['do they verify their email', 'signup'],
    ['what schools do people search for', 'search'],
    ['can people find a university', 'findSchool'],
    ['how much time do they spend on each section', 'time'],
    ['where do people leave', 'leaving'],
    ['any broken buttons?', 'errors'],
    ['does forgot password work', 'passwordReset'],
    ['how long does sign up take', 'signupTime'],
    ['how long does it take to sign up?', 'signupTime'],
    ['how is sign up going', 'signup'],
    ['which fields do people struggle with', 'fields'],
    ['which schools get the most visitors', 'schools'],
    ['when is the site busiest', 'busiest'],
    ['what time do people visit', 'busiest'],
    ['how many visitors per school', 'schools'],
    ['can people find a school', 'findSchool'],
    ['is the confirm password box confusing', 'fields'],
  ])('"%s" is %s', (question, id) => {
    expect(chat.matchIntent(question)?.id).toBe(id);
  });

  test('words that only contain "form" are not about form fields', () => {
    expect(chat.matchIntent('how is the platform performing')?.id).not.toBe('fields');
  });

  test('nothing for unrelated questions', () => {
    expect(chat.matchIntent('what is the weather')).toBeNull();
  });
});

test('daysFrom reads the period out of the question', () => {
  expect(chat.daysFrom('in the last 30 days')).toBe(30);
  expect(chat.daysFrom('last 200 days')).toBe(90);
  expect(chat.daysFrom('what happened today')).toBe(1);
  expect(chat.daysFrom('this month')).toBe(30);
  expect(chat.daysFrom('where do people leave')).toBeNull();
});

test('duration reads like a person would say it', () => {
  expect(chat.duration(45000)).toBe('45s');
  expect(chat.duration(130000)).toBe('2m 10s');
  expect(chat.duration(120000)).toBe('2m');
  expect(chat.duration(3900000)).toBe('1h 5m');
  expect(chat.duration((135 * 60 + 21) * 60000)).toBe('5d 15h');
  expect(chat.duration(2 * 24 * 3600000)).toBe('2d');
  expect(chat.duration(null)).toBe('an unknown time');
});

describe('ask', () => {
  test('every question has an answer when there is no data', async () => {
    for (const { id } of chat.QUESTIONS) {
      const result = await chat.ask({ intent: id });
      expect(result.intent).toBe(id);
      expect(result.lines.length).toBeGreaterThan(0);
      result.lines.forEach((line) => expect(line).not.toMatch(/undefined|NaN|null/));
    }
  });

  test('every question has an answer with data', async () => {
    await seedVisits();
    for (const { id } of chat.QUESTIONS) {
      const result = await chat.ask({ intent: id });
      result.lines.forEach((line) => expect(line).not.toMatch(/undefined|NaN|null|\[object/));
    }
  });

  test('where users get stuck', async () => {
    await seedVisits();
    const result = await chat.ask({ question: 'Where do users get stuck?' });
    expect(result).toMatchObject({ intent: 'stuck', title: 'Where do users get stuck?', days: 7 });
    expect(result.lines).toEqual([
      'The login page has the most trouble: 3 failed submits across 2 visits, and 50% of those visits ended there.',
      'Next is the home page: 1 rage click across 3 visits, and 66.7% of those visits ended there.',
      'Rage clicks on button "Search" on the home page (1 visit).',
      'The biggest drop is in "Find a school": only 33.3% of the 3 who got to "opened the home page" went on to "opened a school page".',
    ]);
  });

  test('the login flow', async () => {
    await seedVisits();
    const result = await chat.ask({ intent: 'login' });
    expect(result.lines).toEqual([
      '2 visits opened the login page.',
      'Submitted the form: 2 of 2 (100%), 13s later (median).',
      'Logged in: 1 of 2 (50%), 20s later (median).',
      '1 visit submitted the form but never got in.',
      '"Invalid email or password" was shown 3 times in 2 visits.',
    ]);
  });

  test('sign up timing', async () => {
    await seedSignups();
    const result = await chat.ask({ intent: 'signupTime' });
    expect(result.lines).toEqual([
      '2 of 3 visitors who opened the sign up page finished the form. It took 1m 5s (median), and 9 in 10 were done within 1m 30s.',
      'Opening the email link took 2m after signing up (median, same browser only).',
      'People asked for the email again 1 time.',
      '1 of 2 new accounts reached the dashboard, 4m 20s after creating the account (median); 9 in 10 within 4m 20s.',
    ]);
  });

  test('form fields', async () => {
    await seedFields();
    const result = await chat.ask({ intent: 'fields' });
    expect(result.lines).toEqual([
      '"Confirm password" on the sign up page: 1 visit stopped there, "Passwords do not match." showed 2 times, 10 corrections, 9s spent in it (median).',
      '"Code" on the login page: 1 visit stopped there, "That code is not right. Please try again." showed 1 time, 2 corrections, 8s spent in it (median).',
    ]);
  });

  test('visitors per school', async () => {
    await seedSchools();
    const result = await chat.ask({ intent: 'schools' });
    expect(result.lines).toEqual([
      '3 visitors looked at 2 schools in the last 7 days.',
      'Most visited: ICTU (2 visitors, about 0.4 a day, 40s per visit); UB (1 visitor, about 0.1 a day, 20s per visit).',
      "1 view landed on a school page that doesn't exist.",
    ]);
  });

  test('busiest times', async () => {
    await seedVisits();
    const result = await chat.ask({ intent: 'busiest' });
    expect(result.lines).toHaveLength(2);
    expect(result.lines[0]).toMatch(/^The busiest day was \w{3} \d{1,2} \w{3}, with 4 visits \(about 0\.5 a day on average\)\.$/);
    expect(result.lines[1]).toMatch(/^Most visits start between \d\d:00 and \d\d:00, and \w+day is the busiest day of the week \(Africa\/Douala time\)\.$/);
  });

  test('a period in the question wins over the one sent', async () => {
    await seedVisits();
    const result = await chat.ask({ question: 'how is the site doing today', days: 30 });
    expect(result.days).toBe(1);
    expect(result.lines[0]).toMatch(/^In the last day: /);
  });

  test('unknown questions get the list of things it can answer', async () => {
    const result = await chat.ask({ question: 'what is the weather' });
    expect(result.intent).toBeNull();
    expect(result.lines).toContain('• Where do users get stuck?');
  });
});
