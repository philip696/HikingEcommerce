# Rinjani

A demo marketplace for hiking gear. Each brand has its own store and catalog.
Anyone can browse; signed-in shoppers keep a cart, write reviews and check
out. Payments are simulated and no real money moves.

The shop was first called Switchback. Infrastructure names keep the old name
(the stack `switchback` used below and the Cognito app client
`switchback-web`), so existing deployments keep working.

Checkout runs the existing AWS order workflow (validate, create, check
inventory, simulate payment, confirm, notify) once per cart line.

```
backend/
  template.yaml                  AWS SAM: tables, Cognito, HTTP API, Lambdas, Express state machine, S3 + CloudFront
  statemachine/order-workflow.asl.json
  validate-order/ create-order/ check-inventory/ simulate-payment/
  confirm-order/ fail-order/ send-notificatioin/          the existing workflow Lambdas
  list-brands/ get-brand/ list-products/ get-product/
  cart-get/ cart-add/ cart-update/ cart-remove/
  list-reviews/ submit-review/ list-my-orders/ checkout/ pre-sign-up/
  shared/python/sb_shared/       Lambda layer: HTTP helpers, catalog, cart, reviews
  seed/                          hiking_gear_products.csv, images/, logos/, load_seed.py,
                                 fetch_images.py, fetch_logos.py
  local/                         local dev server and in-process workflow runner
  tests/                         pytest + moto
frontend/                        Next.js 16 (App Router), TypeScript, Tailwind 4
  src/lib/api.ts                 the one typed API client
  e2e/                           Playwright tests
```

## Deploy

Using AWS Academy Learner Lab? Skip to
[Deploy to AWS Academy Learner Lab](#deploy-to-aws-academy-learner-lab).
To try the store without AWS, see [Run locally](#run-locally).

You need an AWS account with credentials configured, the
[AWS SAM CLI](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/install-sam-cli.html),
the AWS CLI, Python 3.12 and Node.js 20 or newer. Everything deploys to
`us-east-1`.

### 1. Clear the old workflow resources

The stack creates the seven workflow Lambdas with their existing names
(`validate-order`, `create-order`, `check-inventory`, `simulate-payment`,
`confirm-order`, `fail-order`, `send-notificatioin`). If the hand-made versions
still exist in the account and region, CloudFormation cannot create them.
Delete those seven functions first, or deploy into another account. The old
Standard state machine, tables and SNS topic can stay. The stack creates its
own, and nothing else uses the old ones.

### 2. Deploy the backend

```bash
cd backend
sam build
sam deploy --guided --region us-east-1
```

Answers for the guided prompts:

| Prompt | Answer |
| --- | --- |
| Stack name | `switchback` (the seed step uses this name) |
| Parameter FrontendOrigin | `http://localhost:3000` for local development, or your hosted frontend's origin, for example `https://shop.example.com` |
| Parameter OpsEmail | an email for the ops order notifications, or leave empty |
| Parameter LabRoleArn | leave empty in a normal account. In AWS Academy Learner Lab, follow "Deploy to AWS Academy Learner Lab" below instead |
| Allow SAM CLI IAM role creation | `y` |
| "... may not have authorization defined, Is this okay?" | `y` for each public read function (brands, products, reviews list). Those routes are public on purpose. |
| Save arguments to configuration file | `y` |

If you set OpsEmail, confirm the subscription email that SNS sends. That
topic is an ops feed for every order. It is never sent to shoppers.

Print the stack outputs:

```bash
aws cloudformation describe-stacks --stack-name switchback --region us-east-1 \
  --query "Stacks[0].Outputs" --output table
```

### 3. Load the catalog

```bash
python3.12 -m venv .venv && .venv/bin/pip install -r requirements-dev.txt
.venv/bin/python seed/load_seed.py --stack-name switchback
```

This loads the 250 products in `seed/hiking_gear_products.csv` and the 43
brands named in it, and uploads the product photos in `seed/images/` and the
brand logos in `seed/logos/` to the images bucket behind CloudFront. To check
the files without touching AWS, add `--check`. See "Replacing the catalog"
below.

The product photos and brand logos are not in the repository (the photos and
logos belong to their owners). Get them first with `seed/fetch_images.py` and
`seed/fetch_logos.py` (see below), or load without them by adding
`--skip-missing-images`: products then show a placeholder tile and brands
their name as a wordmark.

### 4. Run the frontend

```bash
cd ../frontend
cp .env.local.example .env.local   # then fill in the values below
npm install
npm run dev                        # http://localhost:3000
```

To host it, run `npm run build && npm start` on any Node host, or connect the
folder to AWS Amplify Hosting or Vercel. Use the same environment variables.
Then redeploy the backend with `FrontendOrigin` set to the hosted origin so
CORS allows it (`sam deploy --parameter-overrides FrontendOrigin=https://...`).

### 5. Check it works

Sign up, open two brand stores, add a product from each to the cart, then
check out. The bill shows for about 3.5 seconds, then "Payment successful".
The product pages show lower stock, and the order appears in My orders. Then
put more of a product in the cart than another shopper leaves in stock, and
check out. The result says "Insufficient inventory" and the item stays in the
cart.

## Deploy to AWS Academy Learner Lab

Learner Lab cannot create IAM roles and blocks CloudFront, so the deploy sets
two parameters:

- `LabRoleArn`: every function and the state machine use the lab's `LabRole`.
- `UseCloudFront=false`: photos and logos are served straight from S3. The
  images bucket then allows public reads, so keep nothing private in it.

Start from the project root (the folder with this README).

### 1. Add the lab credentials

Start the lab, open "AWS Details", then "AWS CLI: Show". Paste the whole block
into `~/.aws/credentials`, replacing the old `[default]` section. The
credentials expire with the session, so repeat this each time.

### 2. Install the tools (first time only)

You need Python 3.12 and Node.js 20 or newer. This installs the SAM CLI and
the Python packages inside the project:

```bash
python3.12 -m venv .sam-cli && .sam-cli/bin/pip install aws-sam-cli
python3.12 -m venv backend/.venv && backend/.venv/bin/pip install -r backend/requirements-dev.txt
```

### 3. Deploy the backend

If you built the old workflow by hand in this lab account, delete its seven
Lambdas first (see "Clear the old workflow resources").

```bash
cd backend
ACCOUNT=$(.venv/bin/python -c "import boto3; print(boto3.client('sts', region_name='us-east-1').get_caller_identity()['Account'])")
../.sam-cli/bin/sam build
../.sam-cli/bin/sam deploy \
  --stack-name switchback --region us-east-1 \
  --resolve-s3 --capabilities CAPABILITY_IAM \
  --parameter-overrides \
    LabRoleArn=arn:aws:iam::$ACCOUNT:role/LabRole \
    UseCloudFront=false \
    FrontendOrigin=http://localhost:3000
```

`CAPABILITY_IAM` is required because the template contains roles for normal
accounts. With `LabRoleArn` set, none of them are created. To get an email for
each order, add `OpsEmail=you@example.com` to the parameters and confirm the
message SNS sends.

### 4. Load the products and photos

Still in `backend/`:

```bash
.venv/bin/python seed/load_seed.py --stack-name switchback \
  --products seed/hiking_gear_products.csv
```

### 5. Run the frontend

Still in `backend/`. This writes the deployed API address and Cognito client
id into `frontend/.env.local`, replacing what is there:

```bash
.venv/bin/python - <<'EOF' > ../frontend/.env.local
import boto3
stack = boto3.client("cloudformation", region_name="us-east-1").describe_stacks(StackName="switchback")["Stacks"][0]
out = {o["OutputKey"]: o["OutputValue"] for o in stack["Outputs"]}
print(f"NEXT_PUBLIC_API_URL={out['ApiUrl']}")
print(f"NEXT_PUBLIC_COGNITO_CLIENT_ID={out['UserPoolClientId']}")
EOF
cd ../frontend
npm install
npm run dev
```

Open http://localhost:3000, sign up, add something to the cart and check out.
Restart `npm run dev` whenever `.env.local` changes. To go back to the local
stack, use the `.env.local` from "Run locally".

The deployed stack stays in the account between sessions. To run the frontend
again later, only `npm run dev` is needed. Refresh the credentials for deploy
or seed commands.

### If a deploy fails

- `InvalidClientTokenId` or `ExpiredToken`: the credentials are stale (step 1).
- "not authorized to perform: iam:CreateRole": `LabRoleArn` was not set.
- "not authorized to perform: cloudfront:...": `UseCloudFront=false` was not set.
- "Function already exists": delete the hand-made workflow Lambdas.
- The stack is in `ROLLBACK_COMPLETE`: delete the `switchback` stack in the
  CloudFormation console, fix the cause and deploy again.

## Environment variables

Frontend (`frontend/.env.local`; values are inlined at build time):

| Variable | Value |
| --- | --- |
| `NEXT_PUBLIC_API_URL` | stack output `ApiUrl` |
| `NEXT_PUBLIC_COGNITO_CLIENT_ID` | stack output `UserPoolClientId` |
| `NEXT_PUBLIC_AWS_REGION` | `us-east-1` (default) |
| `NEXT_PUBLIC_COGNITO_ENDPOINT` | only for the local dev server: `http://localhost:4000/cognito` |

Backend Lambdas get theirs from `template.yaml`, so you set nothing by hand:
`INVENTORY_TABLE`, `ORDERS_TABLE`, `BRANDS_TABLE`, `CARTS_TABLE`,
`REVIEWS_TABLE`, plus `SNS_TOPIC_ARN` (send-notificatioin) and
`STATE_MACHINE_ARN` (checkout).

Tests: `E2E_BASE_URL` (default `http://localhost:3000`), `E2E_LOCAL=1` (start
the local stack automatically), `PW_CHANNEL=chrome` (use installed Chrome).

## Run locally

### Without AWS (local dev server)

`backend/local/server.py` runs the real Lambda handlers on in-memory moto
tables. It loads `seed/hiking_gear_products.csv` with whatever photos
and logos are in `seed/images/` and `seed/logos/`, and placeholders for the rest. Checkout goes through `statemachine/order-workflow.asl.json` in
process, using the same Lambdas. The server also stands in for Cognito sign
up and sign in. Data resets when it stops.

```bash
cd backend
python3.12 -m venv .venv && .venv/bin/pip install -r requirements-dev.txt
.venv/bin/python local/server.py            # http://localhost:4000

# in another terminal
cd frontend
cat > .env.local <<'EOF'
NEXT_PUBLIC_API_URL=http://localhost:4000
NEXT_PUBLIC_COGNITO_CLIENT_ID=local-client
NEXT_PUBLIC_COGNITO_ENDPOINT=http://localhost:4000/cognito
EOF
npm install && npm run dev                  # http://localhost:3000
```

### Against the deployed backend

Deploy with `FrontendOrigin=http://localhost:3000` (the default), put the
stack outputs in `frontend/.env.local`, and run `npm run dev`.

## Tests

```bash
# Backend unit tests (moto), with coverage
cd backend && .venv/bin/pytest --cov=. --cov-report=term-missing
.venv/bin/cfn-lint template.yaml

# Frontend checks
cd frontend && npm run typecheck && npm run lint && npm run build

# Playwright, against the local stack (starts it if it is not running)
npx playwright install chromium
E2E_LOCAL=1 npx playwright test
# on macOS 13, where Playwright has no bundled Chromium, use installed Chrome
E2E_LOCAL=1 PW_CHANNEL=chrome npx playwright test

# Playwright, against a deployed stack and frontend
E2E_BASE_URL=https://shop.example.com npx playwright test
```

The backend handler tests use a small made-up catalog in
`backend/tests/fixtures/` (5 brands, 12 products), so their numbers do not
change when the store's CSV does. The store itself loads only the CSV.

The Playwright tests sign up new accounts (`e2e-...@example.com`) and buy real
stock. Against a deployed stack, reload stock between runs with
`seed/load_seed.py --stack-name switchback --reset-stock`.

## API

Public routes need no token. Every other route needs
`Authorization: Bearer <Cognito ID token>`. The user id always comes from the
token, never from the request.

| Route | Auth | Lambda |
| --- | --- | --- |
| `GET /brands` | public | list-brands |
| `GET /brands/{slug}?category&minPrice&maxPrice&sort&page&pageSize` | public | get-brand |
| `GET /products?q&brand&category&minPrice&maxPrice&sort&page&pageSize` | public | list-products |
| `GET /products/{productId}` | public | get-product |
| `GET /products/{productId}/reviews` | public | list-reviews |
| `POST /products/{productId}/reviews` `{rating, title, body}` | JWT | submit-review |
| `GET /cart` | JWT | cart-get |
| `POST /cart/items` `{productId, quantity}` | JWT | cart-add |
| `PATCH /cart/items/{productId}` `{quantity}` | JWT | cart-update |
| `DELETE /cart/items/{productId}` | JWT | cart-remove |
| `GET /orders` | JWT | list-my-orders |
| `POST /checkout` | JWT | checkout |

Prices are integer cents (`minPrice` and `maxPrice` too). `sort` is
`relevance`, `price-asc`, `price-desc` or `rating`. Errors return
`{"error": "..."}` with a message that is safe to show.

`POST /checkout` returns
`{checkoutId, lines: [{orderId, productID, name, brandName, quantity, unitPriceCents, status, reason?}], totalCents}`.
`status` is `CONFIRMED`, `FAILED` or `REJECTED`. `totalCents` counts confirmed
lines only. Confirmed lines leave the cart and failed lines stay.

## Replacing the catalog

Edit or replace `backend/seed/hiking_gear_products.csv`, or pass other files,
then rerun the loader. It handles any number of products. `--products` can be
repeated, and each file can be `.json` or `.csv`. JSON product files name
their brands by `brandId`, so they also need a brands file passed with
`--brands` (a JSON list of `brandId`, `name`, `slug` and optional `logo` and
`blurb`).

CSV files need the columns `Product_ID, Category, Product_Name, Brand,
Price_USD`. Case, spaces and underscores in the headers don't matter. The
optional columns are `Stock`, `Description` and `Image_URLs` (several URLs
separated by `|`).

- Brands are created from the Brand column, with slugs such as
  `the-north-face`.
- A brand name repeated at the start of a product name is dropped, so
  "Gregory Baltoro 65" becomes "Baltoro 65".
- Prices in dollars become integer cents.
- Rows without a Stock value get `--default-stock` (20 unless you change it).
- Bad rows are reported with their line numbers, and nothing is written.

### Product photos from DuckDuckGo

`backend/seed/fetch_images.py` finds one photo per CSV row:

1. It searches "brand + product name" on DuckDuckGo Images.
2. It takes the first result that is at least 600px on both sides.
3. It downloads the image and checks it really is that size.
4. It saves it as `seed/images/<Product_ID>.jpg`, scaled to fit 1200px.
5. It writes `images/<Product_ID>.jpg` into the CSV's `Image_URLs` column.

The next seed load uploads the photos to S3 and serves them through
CloudFront.

```bash
cd backend
.venv/bin/pip install -r requirements-dev.txt
.venv/bin/python seed/fetch_images.py --limit 5    # try a few first
.venv/bin/python seed/fetch_images.py              # every row still missing a photo
.venv/bin/python seed/fetch_images.py --only BAG001,SHL010 --force   # redo chosen rows
```

- It opens a visible Chrome window, because DuckDuckGo shows a bot check to
  headless browsers. If the check appears anyway, the script pauses until you
  solve it in the window.
- It waits about 3 seconds between searches (`--delay`).
- It is resumable: the CSV is saved after every photo, and rows that already
  have one are skipped. Ctrl+C stops it safely.
- `--min-size`, `--max-side` and `--tries` change the size rules and how many
  results it tries per product. `--channel ""` uses Playwright's own Chromium
  instead of installed Chrome.
- `seed/images/sources.json` records the page and URL each photo came from.
  The photos belong to their owners, so check you may use them before
  publishing the store.
- To replace a wrong photo, delete `seed/images/<Product_ID>.jpg` and rerun
  with `--only <Product_ID>`.

### Brand logos from the brands' websites

`backend/seed/fetch_logos.py` saves one logo per brand as a 512 x 512 PNG:

1. It finds the brand's own website among the pages its product photos came
   from (`seed/images/sources.json`), for example patagonia.com.au for
   Patagonia. `--site "MSR=https://www.msrgear.com"` gives a site by hand.
2. On that home page it takes the logo in the page header, or else the site's
   icon (manifest icons, an SVG icon, the Apple touch icon or the largest
   favicon).
3. It draws the logo centred on a transparent 512 x 512 canvas and keeps it
   only if it shows on the store's light brand tiles: not blank, not white,
   and not a search, cart, menu or country-flag icon.
4. It saves it as `seed/logos/<slug>.png` and records the site, page and image
   in `seed/logos/sources.json`. The next seed load uploads it as the brand's
   logo.

```bash
cd backend
.venv/bin/python seed/fetch_logos.py --list           # each brand's site; fetches nothing
.venv/bin/python seed/fetch_logos.py                  # every brand still missing a logo
.venv/bin/python seed/fetch_logos.py --only msr --site "MSR=https://www.msrgear.com"
.venv/bin/python seed/fetch_logos.py --only osprey --force   # fetch one again
```

- 22 of the 43 brands have their own site in the photo sources; the others
  keep their name as a wordmark until you give a site with `--site`.
- It opens a visible Chrome window by default; some sites block headless
  browsers (`--headless` hides it). It is resumable and skips brands that
  already have a logo file.
- To replace a wrong logo, delete `seed/logos/<slug>.png` and rerun with
  `--only <slug>`.
- Logos are trademarks of their owners, so check you may use them before
  publishing the store.

- `images` entries can be full URLs (stored as they are, for example scraped
  images) or paths relative to the JSON file (uploaded to the images bucket
  and served through CloudFront).
- `logo` in a brands file works the same way. A brand without one uses
  `seed/logos/<slug>.png` (or `.svg`, `.jpg`, `.webp`) when that file exists,
  otherwise it shows its name as a text wordmark. A product without images
  shows a tinted placeholder tile.
- A rerun updates names, prices, descriptions, specs and images. It keeps
  stock and the review summary unless you pass `--reset-stock`.
- The loader validates the whole file first, lists every problem it finds and
  writes nothing if any exist.

```json
{
  "productID": "ridgeline-ascent-38",
  "name": "Ascent 38 pack",
  "brandId": "brand-ridgeline",
  "category": "Backpacks",
  "priceCents": 18900,
  "stock": 14,
  "description": "...",
  "specs": { "Volume": "38 L", "Weight": "1.15 kg" },
  "images": ["https://cdn.example.com/ascent-38.jpg", "images/ascent-38-side.jpg"]
}
```

## Future development

- Home page mountain backdrop: shape the 3D mountain as Mount Rinjani itself,
  with its crater rim and the lake inside, and make the summit reveal the
  surprise moment. The scene code is in
  `frontend/src/components/mountain/scene/` (terrain in `terrain-data.ts`,
  camera and summit view in `stage.ts`).
- 3D product views: give every product a 3D model, so each product display can
  be looked at in 3D, shown on a mannequin as it would be in real life.
