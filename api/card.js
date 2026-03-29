const GITHUB_TOKEN = process.env.GITHUB_TOKEN;

async function fetchStats(username) {
  const query = `
    query($username: String!) {
      user(login: $username) {
        name
        followers { totalCount }
        repositories(ownerAffiliations: OWNER, isFork: false, first: 100) {
          nodes {
            stargazerCount
            primaryLanguage { name color }
          }
        }
        contributionsCollection {
          totalCommitContributions
          totalPullRequestContributions
          totalIssueContributions
          totalRepositoryContributions
        }
      }
    }
  `;

  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${GITHUB_TOKEN}`,
    },
    body: JSON.stringify({ query, variables: { username } }),
  });

  const json = await res.json();
  if (json.errors) throw new Error(json.errors[0].message);

  const user = json.data.user;
  const repos = user.repositories.nodes;

  const stars = repos.reduce((sum, r) => sum + r.stargazerCount, 0);

  // Count languages
  const langMap = {};
  for (const repo of repos) {
    if (repo.primaryLanguage) {
      const { name, color } = repo.primaryLanguage;
      langMap[name] = langMap[name] || { count: 0, color };
      langMap[name].count++;
    }
  }
  const topLangs = Object.entries(langMap)
    .sort((a, b) => b[1].count - a[1].count)
    .slice(0, 4)
    .map(([name, { count, color }]) => ({ name, count, color }));

  const total = topLangs.reduce((s, l) => s + l.count, 0);
  topLangs.forEach(l => { l.pct = Math.round((l.count / total) * 100); });

  return {
    name: user.name || username,
    commits: user.contributionsCollection.totalCommitContributions,
    prs: user.contributionsCollection.totalPullRequestContributions,
    issues: user.contributionsCollection.totalIssueContributions,
    stars,
    followers: user.followers.totalCount,
    topLangs,
  };
}

function rankLabel(commits, stars, prs) {
  const score = commits * 1 + stars * 10 + prs * 3;
  if (score >= 500) return { grade: 'A+', color: '#4ade80' };
  if (score >= 300) return { grade: 'A', color: '#4ade80' };
  if (score >= 150) return { grade: 'B+', color: '#60a5fa' };
  if (score >= 80)  return { grade: 'B', color: '#60a5fa' };
  if (score >= 40)  return { grade: 'C+', color: '#e6b86a' };
  return { grade: 'C', color: '#e6b86a' };
}

function buildSVG(s) {
  const { grade, color: gradeColor } = rankLabel(s.commits, s.stars, s.prs);

  const stats = [
    { label: 'Total Commits', value: s.commits.toLocaleString() },
    { label: 'Pull Requests', value: s.prs.toLocaleString() },
    { label: 'Issues',        value: s.issues.toLocaleString() },
    { label: 'Stars Earned',  value: s.stars.toLocaleString() },
    { label: 'Followers',     value: s.followers.toLocaleString() },
  ];

  const statRows = stats.map((st, i) => `
    <g transform="translate(0, ${i * 30})">
      <circle cx="6" cy="6" r="3" fill="#e6b86a" opacity="0.8"/>
      <text x="18" y="10" font-family="'Segoe UI',sans-serif" font-size="13" fill="#c9d1d9">${st.label}</text>
      <text x="310" y="10" font-family="'Segoe UI',sans-serif" font-size="13" font-weight="600" fill="#f0f6fc" text-anchor="end">${st.value}</text>
    </g>
  `).join('');

  // Language bars
  let barX = 0;
  const langBars = s.topLangs.map(l => {
    const w = Math.round((l.pct / 100) * 310);
    const bar = `<rect x="${barX}" y="0" width="${w}" height="8" rx="4" fill="${l.color || '#e6b86a'}"/>`;
    barX += w;
    return bar;
  }).join('');

  const langLabels = s.topLangs.map((l, i) => `
    <g transform="translate(${i * 80}, 0)">
      <circle cx="6" cy="6" r="5" fill="${l.color || '#e6b86a'}"/>
      <text x="16" y="10" font-family="'Segoe UI',sans-serif" font-size="11" fill="#94a3b8">${l.name} ${l.pct}%</text>
    </g>
  `).join('');

  return `
<svg width="400" height="340" viewBox="0 0 400 340" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0d1117"/>
      <stop offset="100%" stop-color="#161b22"/>
    </linearGradient>
    <linearGradient id="accent" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#e6b86a"/>
      <stop offset="100%" stop-color="#d4956a"/>
    </linearGradient>
  </defs>

  <!-- Background -->
  <rect width="400" height="340" rx="14" fill="url(#bg)"/>
  <rect width="400" height="340" rx="14" fill="none" stroke="#30363d" stroke-width="1"/>

  <!-- Top accent line -->
  <rect x="0" y="0" width="400" height="3" rx="2" fill="url(#accent)"/>

  <!-- Header -->
  <text x="24" y="38" font-family="'Segoe UI',sans-serif" font-size="16" font-weight="700" fill="#f0f6fc">${s.name}</text>
  <text x="24" y="56" font-family="'Segoe UI',sans-serif" font-size="12" fill="#6e7681">GitHub Stats · ${new Date().getFullYear()}</text>

  <!-- Grade circle -->
  <circle cx="360" cy="44" r="28" fill="#161b22" stroke="#30363d" stroke-width="1.5"/>
  <text x="360" y="38" font-family="'Segoe UI',sans-serif" font-size="10" fill="#6e7681" text-anchor="middle">Rank</text>
  <text x="360" y="57" font-family="'Segoe UI',sans-serif" font-size="18" font-weight="800" fill="${gradeColor}" text-anchor="middle">${grade}</text>

  <!-- Divider -->
  <line x1="24" y1="72" x2="376" y2="72" stroke="#21262d" stroke-width="1"/>

  <!-- Stats -->
  <g transform="translate(24, 90)">
    ${statRows}
  </g>

  <!-- Divider -->
  <line x1="24" y1="248" x2="376" y2="248" stroke="#21262d" stroke-width="1"/>

  <!-- Languages label -->
  <text x="24" y="272" font-family="'Segoe UI',sans-serif" font-size="12" font-weight="600" fill="#8b949e">Top Languages</text>

  <!-- Language bar -->
  <g transform="translate(24, 283)">
    <rect width="352" height="8" rx="4" fill="#21262d"/>
    ${langBars}
  </g>

  <!-- Language labels -->
  <g transform="translate(24, 308)">
    ${langLabels}
  </g>
</svg>`.trim();
}

export default async function handler(req, res) {
  const username = req.query.username || 'AKXtreme';

  if (!GITHUB_TOKEN) {
    res.status(500).send('GITHUB_TOKEN not set');
    return;
  }

  try {
    const stats = await fetchStats(username);
    const svg = buildSVG(stats);
    res.setHeader('Content-Type', 'image/svg+xml');
    res.setHeader('Cache-Control', 's-maxage=3600, stale-while-revalidate=86400');
    res.status(200).send(svg);
  } catch (err) {
    res.status(500).send(`Error: ${err.message}`);
  }
}
