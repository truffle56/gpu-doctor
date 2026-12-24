# Final project requirements (copied from the course page)

Term, exact Opens/Due dates, and max points are set directly in Moodle when this assignment is created; they are not fixed in this text.

Groups of at most 4 students.

For final project, two suggestions:

- Grafana
- Superset chart plugin
- Others => Let us talk!

Both are much used reporting and monitoring software.

## HOWTO

### Git
Installation: https://git-scm.com/downloads

### Docker
On ubuntu

```
sudo apt update && sudo apt install docker-ce
```

On Mac and Windows: Install Docker Desktop: https://www.docker.com/products/docker-desktop/

More info on docker:
- https://aws.amazon.com/tr/docker/
- https://www.ibm.com/topics/docker
- https://www.geeksforgeeks.org/introduction-to-docker/

If your installation fails: check your BIOS settings for virtualization.

Note: on windows, WSL/WSL2 will be needed. Download ubuntu (22.04) from the Windows Store. Also, from Docker Desktop, turn on Enable WSL Integration.

Note: also on windows, you will need to install node/npm (nvm is suggested) inside WSL/WSL2 separately.

## 1. Grafana
Reading: week9_grafana_plugin.pdf (course material)

### Mandatory Requirement (Minimum to Pass)
Each student must create one Grafana plugin (either a panel plugin or a data source plugin).

To pass the course, the plugin must:
- Build successfully,
- Load inside Grafana,
- And display the student’s own name somewhere inside the plugin UI (e.g., “Developed by John Doe”).

A data source plugin counts as a bonus on top of this (100% + bonus).

This is the only required feature. If the plugin does not load in Grafana, or the student’s name is not visible, the project is not valid.

### Bonus Features (Optional)
The following features are not required, but add bonus points.

**Bonus: Panel Plugin Features**
- Render real data from a Grafana query
- Add 1-2 panel configuration options (colors, text, modes, etc.)
- Add simple interactivity (hover, click, resize)
- Responsive design improvements

**Bonus: Data Source Plugin Features**
- Read data from a REST API or a mock JSON/CSV file
- Add 1-2 query parameters in the query editor
- Convert API data into time-series or table format
- Handle errors (e.g., unreachable API)

**Bonus: AI, Using the Data Grafana Provides**
Open ended: use AI (client side, in the dashboard/plugin JS) together with the data your plugin receives from Grafana. There is no single required feature here; an original, well reasoned use of AI is worth more than a bigger one copied from a tutorial.

## 2. Superset
After installation

```
git clone https://github.com/apache/superset.git -b 4.1
cd superset
```

docker-compose.yml: add :rw to all volumes, add /root as a volume

```
x-superset-volumes: &superset-volumes
  # /app/pythonpath_docker will be appended to the PYTHONPATH in the final container
  - ./docker:/app/docker:rw
  - ./superset:/app/superset:rw
  - ./superset-frontend:/app/superset-frontend:rw
  - superset_home:/app/superset_home:rw
  - ./tests:/app/tests:rw
  - ./root:/root:rw
```

Run: `docker compose up`

After around 30 minutes you will be able to navigate to http://localhost:8088

**Machines with Low Resources:** If your machine is low on resources, you can close/stop these containers: worker*, websocket, nginx, redis

### Implementation
Attach a shell to the superset_node container, then:

```
npm i -g yo
cd /app/superset-frontend/packages/generator-superset
npm i
npm link
mkdir /app/superset-frontend/packages/superset-plugin-chart-hello-world
cd /app/superset-frontend/packages/superset-plugin-chart-hello-world
chmod -R 777 /app/superset-frontend/packages/superset-plugin-chart-hello-world
chmod -R 777 /root/
chmod -R 777 /app/superset-frontend/node_modules/
yo @superset-ui/superset

cd /app/superset-frontend/
npm i
npm i -S /app/superset-frontend/packages/superset-plugin-chart-hello-world
```

/app/superset-frontend/package.json

```
"superset-plugin-chart-hello-world": "file:./packages/superset-plugin-chart-hello-world",
```

/app/superset-frontend/src/visualizations/presets/MainPreset.js

```
import {SupersetPluginChartHelloWorld} from 'superset-plugin-chart-hello-world'
//....
new SupersetPluginChartHelloWorld().configure({ key: 'ext-hello-world' }),
```

superset/superset-frontend/packages/superset-plugin-chart-hello-world/src/plugin/index.ts
Change the chart’s display name from “Hello World” to your own name.

```
cd app/superset-frontend/packages/superset-plugin-chart-hello-world
npm run build
```

As the project, your name will come here as a chart type.

## Needed: Documentation / Demo Video
- Short demo video (1-2 minutes)
- README/Documentation on how it was done, with install/run instructions
- Screenshot of the plugin inside Grafana
- Optional dashboard JSON using the plugin

## Bonus Point Guide
Approximate point values used when grading the optional bonus features above (and the Superset track above). These add on top of the 90% baseline in the Grading Breakdown below; they do not replace it.

| Category | Points | Notes |
|---|---|---|
| Datasource usage | 1 | Using an existing data source |
| Datasource ops | 1, 3, or 5 | Operations performed on a data source, tiered by depth |
| Datasource add | 5 | Building a new data source plugin (matches “data source plugin, it is a bonus” above) |
| Panel ops | 1-15 | Panel-side operations, scaled by number and complexity |
| Additional panel | 1 | Per extra panel beyond the required one |
| AI | 1-10 | Scaled by depth and originality (see “Bonus: AI, Using the Data Grafana Provides” above) |
| GitHub | 1 | Public repository link (see Submission Requirements below) |
| Documentation | 1 | Good presentation of the README/documentation |
| Good code | 1-3 | Code quality |
| Superset | 5 | Choosing the Superset track |
| WebSocket | 5 | Using WebSocket-based live data |
| YouTube | 1 | Demo video published on YouTube |
| Test | 1 | Having tests |
| VBB (very big bonus) | Unscored | Qualitative, see below |

### VBB (very big bonus)
Not a point value. Judged qualitatively on:
- the project’s overall quality,
- the originality of the idea behind the AI section,
- the research value of the AI section and its method,
- the student’s working approach and style.

## Submission Requirements
Upload to Moodle:
- Git repository link (Bonus)
- Plugin folder (source code, plugin.json, build scripts)
- Screenshot of the plugin running in Grafana/Superset showing your name
- Demo video showing it in action

## Grading Breakdown

| Component | Weight |
|---|---|
| Required: Plugin loads + student name visible | 90% |
| Bonus: Panel/Data Source features | + |
| Bonus: Documentation & video | 10% |
| Bonus: UI/UX quality | + |
| Total | 100% + bonuses |

Anyone who creates a working plugin that displays their name receives at least 90% (pass). All additional features are optional.

If you think you deserve a bonus, please indicate it in the documentation.

## Examples of a Passing Project
A minimal panel plugin that renders: “Developed by Jane Smith, Fall 2026”. This alone passes.

PS: The last submission date can be changed according to the final date.

PS: If done in groups, each student in the group must submit the same files and should also indicate the group and its members.
