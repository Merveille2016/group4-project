import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import { AdminHead } from '../components/DashboardLayout'
import './Dashboard.css'

const SECTIONS = [
  ['basics', 'The basics'],
  ['time', 'Time spent'],
  ['schools', 'Visitors per school'],
  ['busiest', 'Busiest periods'],
  ['funnels', 'Who made it through'],
  ['signup', 'How long sign up takes'],
  ['fields', 'Form fields'],
  ['visits', 'Visits, one by one'],
  ['other', 'The other dashboard pages'],
]

function Section({ id, title, children }) {
  return (
    <section className="panel guide-section" id={id} aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`}>{title}</h2>
      {children}
    </section>
  )
}

function Term({ name, children }) {
  return (
    <div className="guide-term">
      <dt>{name}</dt>
      <dd>{children}</dd>
    </div>
  )
}

function Example({ children }) {
  return (
    <div className="guide-example">
      <strong>Example</strong>
      {children}
    </div>
  )
}

// What every number on the dashboard means and how it is worked out, for
// anyone on the team reading the charts
function DashboardGuide() {
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' })
  }, [])

  return (
    <main className="dashboard">
      <AdminHead title="How the numbers work">
        What each number on the dashboard means, how it is calculated, and an example for each.
      </AdminHead>

      <div className="dashboard-body">
        <nav className="panel guide-contents" aria-label="On this page">
          <h2>On this page</h2>
          <ol>
            {SECTIONS.map(([id, title]) => <li key={id}><a href={`#${id}`}>{title}</a></li>)}
          </ol>
        </nav>

        <Section id="basics" title="The basics">
          <p>Every number on the dashboard comes from what visitors did on the site. A few rules apply to all of them.</p>
          <dl>
            <Term name="Who is counted">
              Only visitors who clicked <em>Allow</em> on the tracking banner. People who said no, or never answered, are not counted
              anywhere, so all numbers are about the people who agreed.
            </Term>
            <Term name="Visit">
              One stretch of using the site. A visit ends after 30 minutes without any activity; coming back later starts a new visit.
            </Term>
            <Term name="Visitor">
              One browser. The first time someone allows tracking, their browser gets a random ID. The same person on their phone and
              their laptop counts as two visitors, unless they log in on both.
            </Term>
            <Term name="Who it was">
              If the person was logged in, the dashboard shows their name and email. If they were not logged in but the same browser
              logged in at another time, it shows that person with a <em>same browser</em> tag. Everyone else is an
              <em> Anonymous visitor</em> with the last four characters of their browser ID.
            </Term>
            <Term name="How time is counted">
              Time only counts while the page is on the screen. Switching to another tab or app stops the clock. It also stops after
              5 minutes with no mouse, keyboard, scroll or touch, and the time is counted up to the last activity. A tab left open
              overnight therefore counts the few minutes it was used, not the whole night.
            </Term>
            <Term name="Days and hours">Counted in Cameroon time (Africa/Douala).</Term>
            <Term name="The period">
              Most pages have a period menu: last 24 hours, 7, 30 or 90 days. Every number uses only the visits in that period.
            </Term>
            <Term name="How long data is kept">
              Detailed visit records are deleted after 90 days. Daily totals (visits, visitors, school views and searches per day) are
              kept for good, which is what the <em>Last 12 months</em> views use.
            </Term>
            <Term name="Average and typical">
              The <em>average</em> adds everything up and shares it out equally. The <em>typical</em> value (also called the median) is
              the one in the middle when everything is sorted. One very long visit pulls the average up but barely moves the typical
              value, so when the two are far apart, a few unusual visits are behind it.
            </Term>
          </dl>
          <Example>
            <p>Five visits lasted 1, 2, 2, 3 and 32 minutes.</p>
            <p>Average: (1 + 2 + 2 + 3 + 32) ÷ 5 = <b>8 minutes</b>. Typical: the middle one when sorted = <b>2 minutes</b>.</p>
            <p>Most visits were short; one long visit made the average look high.</p>
          </Example>
        </Section>

        <Section id="time" title="Time spent">
          <p>At the top of <Link to="/dashboard/insights">Visitor insights</Link>.</p>
          <dl>
            <Term name="On the site in total">All the time every visitor spent on the site in the period, added up.</Term>
            <Term name="Average per visitor">The total ÷ the number of visitors. <em>Typical visitor</em> is the middle visitor’s total.</Term>
            <Term name="Average per visit">The total ÷ the number of visits. <em>Typical visit</em> is the middle visit’s length.</Term>
            <Term name="By feature">
              Pages grouped into features: Home and search, School pages, Sign up (with email verification), Log in, Password reset,
              Account and Dashboard. For each: how many visitors used it, the total time, the total ÷ visits and the total ÷ visitors.
            </Term>
            <Term name="By person">
              Everyone ranked by their total time, with their number of visits, time per visit and time on school pages. Click a person
              to see their visits.
            </Term>
          </dl>
          <Example>
            <p>Amina made 2 visits of 6 and 4 minutes; Paul made 1 visit of 2 minutes.</p>
            <p>
              Total: 6 + 4 + 2 = <b>12 minutes</b>. Average per visitor: 12 ÷ 2 visitors = <b>6 minutes</b>. Average per visit:
              12 ÷ 3 visits = <b>4 minutes</b>. Amina is first under By person with 10 minutes.
            </p>
          </Example>
        </Section>

        <Section id="schools" title="Visitors per school">
          <dl>
            <Term name="Visitors">Different people who opened the school’s page.</Term>
            <Term name="Views">Every time the page was opened, by anyone.</Term>
            <Term name="Days visited">The days each person came, added up for everyone. Several visits by one person on the same day count once.</Term>
            <Term name="Avg per day">Days visited ÷ the number of days in the period, including days nobody came. Hover over it to see the sum.</Term>
            <Term name="Time per visit">The typical time spent on the school’s page in one visit.</Term>
            <Term name="Time per visitor">All the time spent on the school’s page ÷ the number of visitors.</Term>
            <Term name="Last 12 months">
              Built from the daily totals, so it shows views, days visited and the average per day over 365 days. Unique visitors and
              time are not kept in the daily totals, so they only show for 90 days or less.
            </Term>
            <Term name="Clicking a school">Lists every visit that opened its page, and when in each visit the school was opened.</Term>
          </dl>
          <Example>
            <p>Over the last 7 days, Amina opened UPAC on Monday and on Tuesday; Paul opened it three times on Monday.</p>
            <p>
              Visitors: <b>2</b>. Views: <b>5</b>. Days visited: Amina 2 + Paul 1 = <b>3</b>. Avg per day: 3 ÷ 7 = <b>0.4</b>.
              If they spent 4 minutes in total on the page, time per visitor is 4 ÷ 2 = <b>2 minutes</b>.
            </p>
          </Example>
        </Section>

        <Section id="busiest" title="Busiest periods">
          <dl>
            <Term name="Visits per day">Each visit counts on the day it started. Periods longer than a month are shown per week, starting on Monday.</Term>
            <Term name="By hour of the day">Visits by the hour they started, for the whole period, so you can see what time of day people come.</Term>
            <Term name="By day of the week">Visits by the weekday they started.</Term>
            <Term name="Last 12 months">Visits per month, from the daily totals. Useful for seasons, such as after exam results.</Term>
          </dl>
          <Example>
            <p>A visit that starts at 23:50 on Monday and ends at 00:20 on Tuesday counts once, on Monday, in the 23:00 hour.</p>
          </Example>
        </Section>

        <Section id="funnels" title="Who made it through">
          <p>Each flow is a list of steps that must happen in this order:</p>
          <dl>
            <Term name="Find a school">Opened the home page → opened a school page.</Term>
            <Term name="Search for a school">Searched → got results → opened a school page.</Term>
            <Term name="Log in">Opened the login page → submitted the form → logged in (the login, or the two factor code, was accepted).</Term>
            <Term name="Sign up">Opened the sign up page → submitted the form → account created → verified the email → logged in.</Term>
            <Term name="Reset a password">Opened forgot password → asked for a link → set a new password.</Term>
          </dl>
          <p>
            Sign up and password reset are followed per browser, because the email link is often opened later, in a new tab. The other
            flows are followed per visit.
          </p>
          <dl>
            <Term name="The bars">The green part is everyone who got as far as that step; the coloured part is the people who stopped just before it.</Term>
            <Term name="The percentage">How many of the people at the step before also made this step.</Term>
            <Term name="“… later”">The typical time between the step before and this one.</Term>
            <Term name="The ring">Everyone who started sits in exactly one slice: finished, or stopped before one of the steps.</Term>
            <Term name="Clicking">Any bar, slice or <em>see who</em> link lists the visits behind it.</Term>
          </dl>
          <Example>
            <p>10 visits opened the login page, 8 submitted the form and 6 logged in.</p>
            <p>
              Submitted the form: 8 of 10 = <b>80%</b>. Logged in: 6 of 8 = <b>75%</b>. Finished: 6 of 10 = <b>60%</b>.
              The ring shows 6 finished, 2 stopped before submitting and 2 stopped before logging in.
            </p>
          </Example>
        </Section>

        <Section id="signup" title="How long sign up takes">
          <dl>
            <Term name="Filling in the form">From first opening the sign up page to the account being created, in the same browser.</Term>
            <Term name="Opening the email link">From the account being created to the verification link being opened, in the same browser.</Term>
            <Term name="Account to dashboard">From the account being created to that person first opening the dashboard, on any device.</Term>
            <Term name="Median and 9 in 10">
              Median is the typical time. <em>9 in 10 within</em> is the time that 9 out of 10 people did it in: the times are sorted
              and the one 90% of the way along is shown.
            </Term>
            <Term name="No data yet">Nobody did that step while being tracked in the period. The card says why.</Term>
          </dl>
          <Example>
            <p>Ten people filled in the form in 30, 35, 40, 40, 45, 50, 55, 60, 70 and 180 seconds.</p>
            <p>Median: halfway between 45 and 50 = 47.5, shown as <b>48s</b>. 9 in 10 within: the 9th time = <b>70s</b>.</p>
          </Example>
        </Section>

        <Section id="fields" title="Form fields">
          <dl>
            <Term name="Time in it">The typical time someone spent in the field each time they used it.</Term>
            <Term name="Corrections">How many times characters were deleted in the field.</Term>
            <Term name="Errors">Error messages shown for the field, like <em>Passwords do not match</em> or <em>Invalid email or password</em>.</Term>
            <Term name="Stopped here">
              Visits where this was the last field used and the form was never sent successfully afterwards. Only counted on pages
              whose forms send something to the server, so the home page search is left out.
            </Term>
          </dl>
          <p>What people type is never recorded, only the field’s name, the time, the number of deletions and any error shown.</p>
          <Example>
            <p>
              Three people reached “Confirm password”. The first moved on while “Passwords do not match” was showing, came back, fixed
              it and signed up. The second also moved on with that error showing, then closed the page. The third typed it right.
            </p>
            <p>Errors: <b>2</b> (the first and the second). Stopped here: <b>1</b> (the second).</p>
          </Example>
        </Section>

        <Section id="visits" title="Visits, one by one">
          <p><em>Had trouble</em> shows visits with at least one of these:</p>
          <dl>
            <Term name="Failed submit">A form was sent and the server said no, or could not be reached.</Term>
            <Term name="Form error">An error was showing when someone left a field, or appeared after using one.</Term>
            <Term name="Rage click">Three clicks within a second on the same spot, without selecting text.</Term>
            <Term name="Dead click">A click on something that looks clickable, after which nothing changed on the page.</Term>
            <Term name="Page error">The page itself ran into an error.</Term>
            <Term name="Search with no results">A search on the home page found nothing.</Term>
          </dl>
          <dl>
            <Term name="Visit length">From the first to the last thing the person did in the visit, including reading time between pages.</Term>
            <Term name="Pages">Pages opened in the visit.</Term>
            <Term name="The timeline">Every step of the visit in order, timed from when it started. Problems are marked in red.</Term>
          </dl>
          <p>
            The list also shows visits for a school (click it in Visitors per school), a person (click them in Time spent) or a funnel
            step (click a bar or slice).
          </p>
        </Section>

        <Section id="other" title="The other dashboard pages">
          <dl>
            <Term name="Overview">
              Your account, the school directory at a glance and <em>Who made it through</em> for the last 7 days. The schools,
              departments and courses come from the school database and leave out suspended schools; the fields of study are a fixed
              list kept in the code.
            </Term>
            <Term name="Ask about visitors">The same numbers as Visitor insights, written as sentences. Add a period to a question, like “in the last 30 days”.</Term>
            <Term name="Schools">
              Add, edit, suspend or remove schools. Changes show on the site straight away in your browser, and on everyone else’s open
              pages within about 10 seconds. Suspended schools disappear from the site but keep their data.
            </Term>
            <Term name="People">
              Everyone with an account. Admins can open the dashboard; new accounts start as regular users. Nobody can remove their own
              admin role, and there is always at least one admin.
            </Term>
          </dl>
        </Section>
      </div>
    </main>
  )
}

export default DashboardGuide
