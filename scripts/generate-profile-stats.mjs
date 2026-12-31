
import fs from "node:fs/promises";

const USERNAME = "Nasrin-Pherdowsi";
const TOKEN = process.env.GITHUB_TOKEN;

if (!TOKEN) {
  throw new Error("GITHUB_TOKEN is not configured.");
}

const QUERY = `
query($login: String!, $from: DateTime!, $to: DateTime!) {
  user(login: $login) {
    repositories(
      first: 100
      ownerAffiliations: OWNER
      privacy: PUBLIC
      isFork: false
    ) {
      nodes {
        languages(first: 20, orderBy: {field: SIZE, direction: DESC}) {
          edges {
            size
            node {
              name
            }
          }
        }
      }
    }

    contributionsCollection(from: $from, to: $to) {
      commitContributionsByRepository(maxRepositories: 100) {
        repository {
          owner { login }
          isPrivate
        }
        contributions { totalCount }
      }

      pullRequestContributionsByRepository(maxRepositories: 100) {
        repository {
          owner { login }
          isPrivate
        }
        contributions { totalCount }
      }

      issueContributionsByRepository(maxRepositories: 100) {
        repository {
          owner { login }
          isPrivate
        }
        contributions { totalCount }
      }

      pullRequestReviewContributionsByRepository(maxRepositories: 100) {
        repository {
          owner { login }
          isPrivate
        }
        contributions { totalCount }
      }
    }
  }
}`;

async function fetchGitHubData() {
  const to = new Date();
  const from = new Date(to);
  from.setFullYear(from.getFullYear() - 1);

  const response = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${TOKEN}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      query: QUERY,
      variables: {
        login: USERNAME,
        from: from.toISOString(),
        to: to.toISOString()
      }
    })
  });

  const result = await response.json();

  if (!response.ok || result.errors) {
    throw new Error(JSON.stringify(result.errors ?? result));
  }

  if (!result.data?.user) {
    throw new Error("GitHub user was not found.");
  }

  return result.data.user;
}

function escapeXml(value) {
  return String(value).replace(/[<>&'"]/g, char => ({
    "<": "&lt;",
    ">": "&gt;",
    "&": "&amp;",
    "'": "&apos;",
    '"': "&quot;"
  })[char]);
}

function darken(hex, factor = 0.58) {
  const value = hex.replace("#", "");

  const r = Math.round(parseInt(value.slice(0, 2), 16) * factor);
  const g = Math.round(parseInt(value.slice(2, 4), 16) * factor);
  const b = Math.round(parseInt(value.slice(4, 6), 16) * factor);

  return `rgb(${r},${g},${b})`;
}

function polar(cx, cy, radius, angle) {
  const radians = angle * Math.PI / 180;

  return {
    x: cx + radius * Math.cos(radians),
    y: cy + radius * Math.sin(radians)
  };
}

function piePath(cx, cy, radius, start, end) {
  const first = polar(cx, cy, radius, start);
  const last = polar(cx, cy, radius, end);

  const largeArc = end - start > 180 ? 1 : 0;

  return [
    `M ${cx} ${cy}`,
    `L ${first.x} ${first.y}`,
    `A ${radius} ${radius} 0 ${largeArc} 1 ${last.x} ${last.y}`,
    "Z"
  ].join(" ");
}

function createLanguageSvg(languageTotals) {
  const palette = [
    "#B0112B",
    "#E18AAA",
    "#F5B7C9",
    "#75002D",
    "#D65C83",
    "#F2A6BD",
    "#9C3153",
    "#F7D3DE",
    "#C94D75",
    "#8A5A70",
    "#E6A0B4",
    "#A83255",
    "#D94F7B",
    "#F0C0D0"
  ];

  const entries = Object.entries(languageTotals)
    .filter(([, bytes]) => bytes > 0)
    .sort((a, b) => b[1] - a[1]);

  const total = entries.reduce((sum, [, bytes]) => sum + bytes, 0);

  if (!total) {
    return `<svg xmlns="http://www.w3.org/2000/svg"
      width="850" height="400" viewBox="0 0 850 400">
      <rect width="850" height="400" rx="20" fill="#FFF7FA"/>
      <text x="425" y="200" text-anchor="middle"
        font-family="Arial" font-size="20" fill="#75002D">
        No public language data available yet
      </text>
    </svg>`;
  }

  const width = 850;
  const height = Math.max(420, 160 + entries.length * 29);
  const cx = 245;
  const cy = 195;
  const radius = 125;
  const depth = 19;

  let angle = -90;

  const slices = entries.map(([name, bytes], index) => {
    const percentage = bytes / total * 100;
    const sweep = bytes / total * 360;
    const start = angle;
    const end = angle + sweep;

    angle = end;

    return {
      name,
      percentage,
      start,
      end,
      color: palette[index % palette.length]
    };
  });

  // The lower copy of each slice creates the 3D side.
  const lowerFaces = slices.map(slice => `
    <path
      d="${piePath(cx, cy + depth, radius, slice.start, slice.end)}"
      fill="${darken(slice.color)}"
      stroke="#FFF7FA"
      stroke-width="2"
      stroke-linejoin="round"
    />
  `).join("");

  // The upper faces animate into view one by one.
  const upperFaces = slices.map((slice, index) => `
    <path
      d="${piePath(cx, cy, radius, slice.start, slice.end)}"
      fill="${slice.color}"
      stroke="#FFF7FA"
      stroke-width="3"
      stroke-linejoin="round"
      opacity="0"
    >
      <animate
        attributeName="opacity"
        from="0"
        to="1"
        begin="${index * 0.10}s"
        dur="0.7s"
        fill="freeze"
      />
    </path>
  `).join("");

  const legend = slices.map((slice, index) => {
    const y = 91 + index * 29;

    return `
      <circle cx="495" cy="${y - 5}" r="6"
        fill="${slice.color}"/>

      <text x="512" y="${y}" class="language">
        ${escapeXml(slice.name)}
      </text>

      <text x="805" y="${y}" class="percentage"
        text-anchor="end">
        ${slice.percentage.toFixed(1)}%
      </text>
    `;
  }).join("");

  return `
<svg xmlns="http://www.w3.org/2000/svg"
  width="${width}" height="${height}"
  viewBox="0 0 ${width} ${height}">

  <defs>
    <linearGradient id="background" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#FFF9FB"/>
      <stop offset="100%" stop-color="#F8DCE6"/>
    </linearGradient>

    <filter id="pieShadow" x="-40%" y="-40%" width="180%" height="200%">
      <feGaussianBlur stdDeviation="10"/>
    </filter>

    <linearGradient id="gloss" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#FFFFFF" stop-opacity=".30"/>
      <stop offset="100%" stop-color="#FFFFFF" stop-opacity="0"/>
    </linearGradient>
  </defs>

  <style>
    text {
      font-family: Arial, sans-serif;
    }

    .heading {
      font-size: 23px;
      font-weight: bold;
      fill: #75002D;
    }

    .subtitle {
      font-size: 12px;
      fill: #9C3153;
    }

    .language {
      font-size: 14px;
      fill: #75002D;
    }

    .percentage {
      font-size: 14px;
      font-weight: bold;
      fill: #B0112B;
    }

    @media (prefers-reduced-motion: reduce) {
      animate {
        display: none;
      }
    }
  </style>

  <rect width="100%" height="100%" rx="22" fill="url(#background)"/>

  <text x="28" y="42" class="heading">
    🌸 My Programming Languages
  </text>

  <text x="28" y="64" class="subtitle">
    Repository language distribution
  </text>

  <ellipse cx="${cx}" cy="${cy + depth + 13}"
    rx="135" ry="27"
    fill="#75002D" opacity=".22"
    filter="url(#pieShadow)"/>

  ${lowerFaces}

  ${upperFaces}

  <!-- Gloss effect -->
  <path
    d="${piePath(cx, cy, radius, -180, 0)}"
    fill="url(#gloss)"
    opacity=".35"
    pointer-events="none"
  />

  <!-- Circling highlight -->
  <g>
    <circle cx="${cx + radius + 9}" cy="${cy}"
      r="5" fill="#FFFFFF" stroke="#B0112B" stroke-width="2"/>

    <animateTransform
      attributeName="transform"
      type="rotate"
      from="0 ${cx} ${cy}"
      to="360 ${cx} ${cy}"
      dur="12s"
      repeatCount="indefinite"
    />
  </g>

  <text x="${cx}" y="${cy - 4}"
    text-anchor="middle" font-size="24"
    font-weight="bold" fill="#75002D">
    ${entries.length}
  </text>

  <text x="${cx}" y="${cy + 18}"
    text-anchor="middle" font-size="12" fill="#75002D">
    Languages
  </text>

  ${legend}

  <text x="28" y="${height - 24}" class="subtitle">
    Automatically generated from public, non-fork repositories.
  </text>
</svg>`;
}

function getExternalContributionTotal(items) {
  return items.reduce((sum, item) => {
    const external =
      item.repository.owner.login.toLowerCase() !== USERNAME.toLowerCase();

    const publicRepository = !item.repository.isPrivate;

    return sum + (external && publicRepository
      ? item.contributions.totalCount
      : 0);
  }, 0);
}

function createActivitySvg(metrics) {
  const items = [
    ["Commits", metrics.commits, "#B0112B"],
    ["Pull requests", metrics.pullRequests, "#D65C83"],
    ["Issues", metrics.issues, "#E18AAA"],
    ["Reviews", metrics.reviews, "#75002D"]
  ];

  const maximum = Math.max(1, ...items.map(item => item[1]));

  const cards = items.map(([label, value], index) => {
    const x = 24 + index * 190;

    return `
      <rect x="${x}" y="65" width="170" height="90"
        rx="14" fill="#FFF7FA" stroke="#F2B6C9"/>

      <text x="${x + 14}" y="96"
        font-size="13" fill="#9C3153">${label}</text>

      <text x="${x + 14}" y="132"
        font-size="28" font-weight="bold" fill="#75002D">${value}</text>
    `;
  }).join("");

  const bars = items.map(([label, value, color], index) => {
    const y = 205 + index * 31;
    const barWidth = value / maximum * 420;

    return `
      <text x="28" y="${y + 13}" font-size="12" fill="#75002D">
        ${label}
      </text>

      <rect x="145" y="${y}" width="420" height="15"
        rx="7" fill="#F8E2EA"/>

      <rect x="145" y="${y}" width="${barWidth}" height="15"
        rx="7" fill="${color}"/>

      <text x="580" y="${y + 13}" font-size="12"
        font-weight="bold" fill="#75002D">${value}</text>
    `;
  }).join("");

  return `
<svg xmlns="http://www.w3.org/2000/svg"
  width="760" height="355" viewBox="0 0 760 355">

  <rect width="760" height="355" rx="18" fill="#FFF7FA"/>

  <text x="25" y="37" font-family="Arial"
    font-size="21" font-weight="bold" fill="#75002D">
    Open-source activity · Last 12 months
  </text>

  ${cards}
  ${bars}

  <text x="25" y="340" font-family="Arial"
    font-size="11" fill="#9C3153">
    Contributions to public repositories owned by others.
  </text>
</svg>`;
}

async function main() {
  console.log("Fetching GitHub profile data...");

  const user = await fetchGitHubData();

  const languageTotals = {};

  for (const repository of user.repositories.nodes) {
    for (const edge of repository.languages.edges) {
      const language = edge.node.name;

      languageTotals[language] =
        (languageTotals[language] ?? 0) + edge.size;
    }
  }

  const contributions = user.contributionsCollection;

  const metrics = {
    commits: getExternalContributionTotal(
      contributions.commitContributionsByRepository
    ),
    pullRequests: getExternalContributionTotal(
      contributions.pullRequestContributionsByRepository
    ),
    issues: getExternalContributionTotal(
      contributions.issueContributionsByRepository
    ),
    reviews: getExternalContributionTotal(
      contributions.pullRequestReviewContributionsByRepository
    )
  };

  await fs.mkdir("assets", { recursive: true });

  await fs.writeFile(
    "assets/language-distribution.svg",
    createLanguageSvg(languageTotals),
    "utf8"
  );

  await fs.writeFile(
    "assets/open-source-activity.svg",
    createActivitySvg(metrics),
    "utf8"
  );

  console.log("Language distribution generated.");
  console.log("Open-source statistics:", metrics);
}

main().catch(error => {
  console.error(error);
  process.exit(1);
});
