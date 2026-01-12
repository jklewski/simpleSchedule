# Simple Schedule - Implementation Plan

## Overview
A Gantt-like scheduler application that displays activities on a timeline, configurable via JSON, and hostable on GitHub Pages.

**Key Requirements:**
- Multi-year support
- View-only web interface (edit JSON directly)
- Multiple tasks per activity (shown on same row)
- Modern, visually appealing design

---

## Data Structure

### Schedule Data (`schedule.json`)
```json
{
  "activities": [
    {
      "name": "Research",
      "color": "#6366f1"
    },
    {
      "name": "Development",
      "color": "#10b981"
    },
    {
      "name": "Testing",
      "color": "#f59e0b"
    }
  ],
  "entries": [
    {
      "activity": "Research",
      "start": "2025-J1",
      "end": "2025-M2",
      "label": "Phase 1",
      "sublabel": "Literature",
      "comment": "Initial literature review"
    },
    {
      "activity": "Research",
      "start": "",
      "end": "2025-A2",
      "label": "Phase 1",
      "sublabel": "",
      "comment": "Deadline for data collection"
    },
    {
      "activity": "Development",
      "start": "2025-F1",
      "end": "2026-J2",
      "label": "Phase 2",
      "sublabel": "Frontend",
      "comment": "Build UI components - spans into next year"
    }
  ]
}
```

### Timeline Format
Format: `YYYY-X#` where YYYY is year, X is month code, # is 1 or 2

| Month     | First Half | Second Half |
|-----------|------------|-------------|
| January   | J1         | J2          |
| February  | F1         | F2          |
| March     | M1         | M2          |
| April     | A1         | A2          |
| May       | Y1         | Y2          |
| June      | U1         | U2          |
| July      | L1         | L2          |
| August    | G1         | G2          |
| September | S1         | S2          |
| October   | O1         | O2          |
| November  | N1         | N2          |
| December  | D1         | D2          |

Examples: `2025-J1` (Jan 2025 first half), `2026-M2` (Mar 2026 second half)

### Entry Rules
- `start` + `end` defined: Bar spans from start to end (inclusive)
- `start` empty + `end` defined: Single segment marker (deadline point)
- Multiple tasks per activity: All render on the same row with the activity's color
- Tasks can span across years (e.g., `2025-N1` to `2026-F2`)

---

## File Structure
```
simpleSchedule/
├── index.html          # Main application
├── style.css           # Styling
├── app.js              # Application logic
├── schedule.json       # Data file (user editable)
└── README.md           # Usage instructions
```

---

## Features

### 1. Gantt Chart Display
- **Rows**: One row per unique activity (grouped automatically)
- **Columns**: Dynamic based on data range (auto-detects min/max year)
- **Bars**: Colored spans using activity's RGB color
- **Markers**: Diamond/point indicators for deadline-only entries (empty start)
- **Multiple tasks per row**: All tasks for an activity appear on the same row

### 2. Visual Design (Modern & Clean)
- **Color palette**: Dark sidebar, light content area, subtle grid lines
- **Typography**: Inter or system font stack, clear hierarchy
- **Activity sidebar**: Fixed left column with activity names
- **Year headers**: Grouped by year with month sub-headers
- **Month columns**: Each month shows two segments (1, 2)
- **Bars**: Rounded corners, subtle shadow, activity color with slight transparency
- **Hover effects**: Tooltip with label, sublabel, comment; bar highlight
- **Horizontal scroll**: Timeline scrolls while activity names stay fixed

### 3. Filtering System
- **Filter panel**: Clean dropdown or pill-style toggles at top
- **Label Filter**: Multi-select to filter by `label` values
- **Sublabel Filter**: Multi-select to filter by `sublabel` values
- Filters use AND logic (must match both if both selected)
- "Clear Filters" button to reset
- URL parameters for shareable filtered views (e.g., `?label=Phase1&sublabel=Frontend`)
- Smooth fade animation when filtering

### 4. GitHub Pages Hosting
- Pure HTML/CSS/JS (no build step required)
- JSON data loaded via fetch
- Works with relative paths
- Shareable URLs with filter state preserved

---

## Implementation Steps

### Step 1: HTML Structure
- Create responsive grid layout
- Activity sidebar with row labels
- Timeline header with month/segment labels
- Chart area for rendering bars

### Step 2: CSS Styling
- Grid-based layout for alignment
- Bar styling with colors and borders
- Hover states and tooltips
- Filter panel styling
- Responsive design for various screen sizes

### Step 3: JavaScript Logic
- Fetch and parse `schedule.json`
- Extract unique activities (determines rows)
- Extract unique labels/sublabels (for filters)
- Map time codes to column positions
- Render bars based on start/end positions
- Handle deadline markers (empty start)

### Step 4: Filter Implementation
- Build filter UI from unique label/sublabel values
- Filter logic to show/hide entries
- URL parameter reading/writing for shareable links
- Local storage for filter persistence (optional)

### Step 5: Interactivity
- Tooltips on hover showing comment
- Click to expand details (optional)
- Smooth animations for filter changes

---

## Technical Decisions

### Time Code Mapping
```javascript
const monthCodes = ['J', 'F', 'M', 'A', 'Y', 'U', 'L', 'G', 'S', 'O', 'N', 'D'];

// Parse "2025-J1" into { year: 2025, monthIndex: 0, half: 1 }
function parseTimeCode(code) {
  const [year, monthHalf] = code.split('-');
  const monthCode = monthHalf.charAt(0);
  const half = parseInt(monthHalf.charAt(1));
  return {
    year: parseInt(year),
    monthIndex: monthCodes.indexOf(monthCode),
    half: half
  };
}

// Convert to absolute column index (for multi-year spanning)
function getAbsoluteIndex(parsed, startYear) {
  const yearOffset = parsed.year - startYear;
  return (yearOffset * 24) + (parsed.monthIndex * 2) + (parsed.half - 1);
}
```

### Bar Positioning
- CSS Grid with dynamic column count based on year range
- Each year = 24 columns (12 months × 2 halves)
- `grid-column: start / end+1` for spanning bars
- Diamond marker for deadline-only entries

### Color Handling
- Colors defined per activity in `activities` array
- RGB hex format (e.g., `#6366f1`)
- Bars use activity color with slight transparency for overlap visibility

---

## Example Visual Layout

```
┌─────────────────────────────────────────────────────────────────────────────┐
│  [Label ▼]  [Sublabel ▼]  [Clear Filters]                                   │
├─────────────┬───────────────────────────────┬───────────────────────────────┤
│             │            2025               │            2026               │
│  Activity   ├───┬───┬───┬───┬───┬───┬───┬───┼───┬───┬───┬───┬───┬───┬───┬───┤
│             │Jan│Feb│Mar│Apr│May│Jun│Jul│...│Jan│Feb│Mar│Apr│May│Jun│Jul│...│
│             │1 2│1 2│1 2│1 2│1 2│1 2│1 2│   │1 2│1 2│1 2│1 2│1 2│1 2│1 2│   │
├─────────────┼───┴───┴───┴───┴───┴───┴───┴───┼───┴───┴───┴───┴───┴───┴───┴───┤
│ Research    │████████████████│     │  ◆     │                               │
│ Development │     │██████████████████████████████████████│                  │
│ Testing     │                               │     │█████████████│           │
└─────────────┴───────────────────────────────┴───────────────────────────────┘

Legend: ████ = duration bar (activity color), ◆ = deadline marker
```

### UI Components
- **Header**: App title, filter dropdowns
- **Year row**: Year labels spanning 24 columns each
- **Month row**: Month abbreviations (Jan-Dec)
- **Segment row**: 1 and 2 indicators under each month
- **Activity rows**: Fixed name on left, scrollable timeline on right

---

## Deployment

1. Push all files to GitHub repository
2. Enable GitHub Pages (Settings → Pages → Deploy from main branch)
3. Access via `https://username.github.io/simpleSchedule/`
4. Share links with filters: `.../?label=Phase1`
5. Others can view and filter; editing requires modifying `schedule.json` directly
