//! Daily fuel price update. When switched on, the server reads Ceylon Petroleum
//! Corporation's published retail prices once a day and adds a new price revision
//! only if a price changed. If the page can't be read, it logs that and changes nothing.
//!
//! Settings (.env):
//!   CPC_PRICE_SYNC=true          switch it on (off unless set)
//!   CPC_PRICE_URL=...            page to read (default below)
//!   CPC_PRICE_SYNC_HOURS=24      how often to check

use chrono::{FixedOffset, NaiveDate, Utc};
use regex::Regex;
use rust_decimal::Decimal;
use sqlx::PgPool;
use std::{str::FromStr, time::Duration};

use crate::routes::fuel_prices::prices_on;

const DEFAULT_URL: &str = "https://ceypetco.gov.lk/marketing-sales/";

/// Prices outside this range are treated as a misread, not a real price.
const MIN_PRICE: i64 = 100;
const MAX_PRICE: i64 = 5000;

/// Today's date in Sri Lanka (UTC+5:30), which is when price changes take effect.
pub fn today_in_sri_lanka() -> NaiveDate {
    let offset = FixedOffset::east_opt(5 * 3600 + 30 * 60).expect("valid offset");
    Utc::now().with_timezone(&offset).date_naive()
}

/// The four prices read from the page, in the order petrol 92, petrol 95,
/// auto diesel, super diesel.
#[derive(Debug, PartialEq)]
pub struct ReadPrices {
    pub petrol_92: Decimal,
    pub petrol_95: Decimal,
    pub auto_diesel: Decimal,
    pub super_diesel: Decimal,
}

/// Starts the daily job if CPC_PRICE_SYNC is switched on. Does nothing otherwise.
pub fn start_if_enabled(pool: PgPool) {
    let enabled = std::env::var("CPC_PRICE_SYNC")
        .map(|v| {
            matches!(
                v.trim().to_lowercase().as_str(),
                "1" | "true" | "yes" | "on"
            )
        })
        .unwrap_or(false);
    if !enabled {
        println!("Daily fuel price update is off (set CPC_PRICE_SYNC=true to switch it on)");
        return;
    }
    let url = std::env::var("CPC_PRICE_URL").unwrap_or_else(|_| DEFAULT_URL.to_string());
    let hours: u64 = std::env::var("CPC_PRICE_SYNC_HOURS")
        .ok()
        .and_then(|h| h.parse().ok())
        .filter(|h| *h > 0)
        .unwrap_or(24);
    println!("Daily fuel price update is on: checking {url} every {hours} hour(s)");

    tokio::spawn(async move {
        let client = match reqwest::Client::builder()
            .timeout(Duration::from_secs(30))
            .user_agent("thrifty-camel-price-update/0.1")
            .build()
        {
            Ok(client) => client,
            Err(e) => {
                eprintln!("fuel price update: could not start the web client: {e}");
                return;
            }
        };
        // The first tick fires straight away, so it also checks once at start-up.
        let mut timer = tokio::time::interval(Duration::from_secs(hours * 3600));
        loop {
            timer.tick().await;
            match run_once(&pool, &client, &url).await {
                Ok(message) => println!("fuel price update: {message}"),
                Err(message) => eprintln!("fuel price update: {message} (nothing changed)"),
            }
        }
    });
}

/// One check: read the page, compare with today's prices, add a revision if any changed.
async fn run_once(pool: &PgPool, client: &reqwest::Client, url: &str) -> Result<String, String> {
    let page = client
        .get(url)
        .send()
        .await
        .and_then(|r| r.error_for_status())
        .map_err(|e| format!("could not load {url}: {e}"))?
        .text()
        .await
        .map_err(|e| format!("could not read {url}: {e}"))?;

    let read = read_prices(&page).ok_or_else(|| {
        format!("could not find all four prices on {url}; the page layout may have changed")
    })?;

    let today = today_in_sri_lanka();
    let now = prices_on(pool, today)
        .await
        .map_err(|e| format!("could not load current prices: {e:?}"))?;
    let current: Vec<Option<Decimal>> = now.prices.iter().map(|p| p.price_rs).collect();
    let fresh = [
        read.petrol_92,
        read.petrol_95,
        read.auto_diesel,
        read.super_diesel,
    ];
    let changed = current
        .iter()
        .zip(fresh.iter())
        .any(|(old, new)| *old != Some(*new));
    if !changed {
        return Ok("prices unchanged".into());
    }

    // ON CONFLICT: if someone already entered a revision for today, keep theirs.
    let inserted = sqlx::query(
        "INSERT INTO fuel_price_revisions
            (effective_from, petrol_92, petrol_95, auto_diesel, super_diesel, source)
         VALUES ($1, $2, $3, $4, $5, 'cpc')
         ON CONFLICT (effective_from) DO NOTHING",
    )
    .bind(today)
    .bind(read.petrol_92)
    .bind(read.petrol_95)
    .bind(read.auto_diesel)
    .bind(read.super_diesel)
    .execute(pool)
    .await
    .map_err(|e| format!("could not save new prices: {e}"))?
    .rows_affected();

    if inserted == 0 {
        Ok(format!(
            "prices changed, but a revision for {today} already exists; left it as it is"
        ))
    } else {
        Ok(format!(
            "new prices from {today}: petrol 92 Rs {}, petrol 95 Rs {}, auto diesel Rs {}, super diesel Rs {}",
            read.petrol_92, read.petrol_95, read.auto_diesel, read.super_diesel
        ))
    }
}

/// Finds the four retail prices in the page. Works on the page's text with the
/// HTML tags removed, looking for each fuel's name followed closely by a price.
/// Returns None unless all four are found and look like real prices.
pub fn read_prices(html: &str) -> Option<ReadPrices> {
    let text = page_text(html);
    // After the fuel name: up to 80 characters with no digits (e.g. " - Rs. "), then the price.
    let price =
        r"[^0-9]{0,80}?([0-9]{1,2},?[0-9]{2,3}(?:\.[0-9]{1,2})?|[0-9]{2,4}(?:\.[0-9]{1,2})?)";
    let pattern = |name: &str| Regex::new(&format!("(?i){name}{price}")).expect("valid pattern");

    let petrol_92 = pattern(r"petrol\s*\(?\s*(?:octane\s*)?92\s*\)?(?:\s*octane)?");
    let petrol_95 = pattern(r"petrol\s*\(?\s*(?:octane\s*)?95\s*\)?(?:\s*octane)?");
    let auto_diesel = pattern(r"auto\s*diesel");
    let super_diesel = pattern(r"super\s*diesel");

    let find = |re: &Regex| -> Option<Decimal> {
        let raw = re.captures(&text)?.get(1)?.as_str().replace(',', "");
        let value = Decimal::from_str(&raw).ok()?;
        let in_range = value >= Decimal::from(MIN_PRICE) && value <= Decimal::from(MAX_PRICE);
        in_range.then_some(value.round_dp(2))
    };

    Some(ReadPrices {
        petrol_92: find(&petrol_92)?,
        petrol_95: find(&petrol_95)?,
        auto_diesel: find(&auto_diesel)?,
        super_diesel: find(&super_diesel)?,
    })
}

/// Removes scripts, styles and tags, and squeezes the spaces.
fn page_text(html: &str) -> String {
    let scripts = Regex::new(r"(?is)<(script|style)[^>]*>.*?</(script|style)>").expect("valid");
    let tags = Regex::new(r"(?s)<[^>]+>").expect("valid");
    let spaces = Regex::new(r"\s+").expect("valid");
    let no_scripts = scripts.replace_all(html, " ");
    let no_tags = tags.replace_all(&no_scripts, " ");
    let decoded = no_tags
        .replace("&nbsp;", " ")
        .replace("&#160;", " ")
        .replace("&amp;", "&");
    spaces.replace_all(&decoded, " ").trim().to_string()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn d(s: &str) -> Decimal {
        Decimal::from_str(s).unwrap()
    }

    #[test]
    fn reads_a_price_table() {
        let html = r#"
          <table><tr><th>Product</th><th>Price</th></tr>
          <tr><td>Petrol Octane 92</td><td>Rs. 299.00</td></tr>
          <tr><td>Petrol Octane 95</td><td>Rs. 361.00</td></tr>
          <tr><td>Lanka Auto Diesel</td><td>Rs. 283.00</td></tr>
          <tr><td>Lanka Super Diesel</td><td>Rs. 313.00</td></tr>
          <tr><td>Kerosene</td><td>Rs. 185.00</td></tr></table>"#;
        assert_eq!(
            read_prices(html),
            Some(ReadPrices {
                petrol_92: d("299.00"),
                petrol_95: d("361.00"),
                auto_diesel: d("283.00"),
                super_diesel: d("313.00"),
            })
        );
    }

    #[test]
    fn reads_cards_with_other_wording() {
        let html = r#"<div class="fuel"><h4>PETROL 92</h4><span>LKR&nbsp;1,005.50</span></div>
            <div><h4>Petrol (95)</h4><span>Rs 361</span></div>
            <div><h4>Auto Diesel</h4><p>Rs: 283.00 per litre</p></div>
            <div><h4>Super Diesel</h4><p>313.00</p></div>"#;
        let p = read_prices(html).unwrap();
        assert_eq!((p.petrol_92, p.petrol_95), (d("1005.50"), d("361")));
    }

    #[test]
    fn gives_up_when_a_price_is_missing() {
        let html = "<p>Petrol 92 Rs 299</p><p>Auto Diesel Rs 283</p><p>Super Diesel Rs 313</p>";
        assert_eq!(read_prices(html), None);
    }

    #[test]
    fn ignores_text_inside_scripts() {
        let html = r#"<script>var a = "Petrol 92 Rs 1";</script>
            <p>Petrol 92 Rs 299</p><p>Petrol 95 Rs 361</p><p>Auto Diesel 283</p><p>Super Diesel 313</p>"#;
        assert_eq!(read_prices(html).unwrap().petrol_92, d("299"));
    }
}
