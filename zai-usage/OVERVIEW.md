# Z.AI Usage

Shows GLM Coding Plan quota in the Paseo Usage widget: the 5-hour and weekly credit
limits with remaining credits, used percentage, and reset time.

## How it works

The plugin registers a Paseo usage source (`registerUsageSource`) associated with the
Pi provider. At each refresh it calls `GET {base}/api/monitor/usage/quota/limit` on the
configured Z.AI base (default `https://api.z.ai`) and maps each `CREDIT_LIMIT` entry to
a usage window and a credits balance.

## Setup

No token is configured in the plugin. The API key is resolved at every refresh by
running `sudo -n /usr/local/bin/vk-secret <mode>` on the daemon machine, the same
command pi uses for model requests. The value is held only in daemon memory for the
duration of the request; it is never stored, displayed, or logged. Settings
(Settings → Plugins → Z.AI Usage) choose which vk-secret mode to use (`key` or
`token`), the API base URL, and the Authorization header format (raw or Bearer).

## Capabilities and limits

- One account per daemon (the vk-secret value is a single credential).
- Reports refresh automatically about every five minutes while usage is listed; each
  refresh makes one `sudo` call (logged by journald on the machine) and one HTTPS
  request to the configured base.
- Unit codes observed on GLM Coding Plan plans: `3` = hours, `6` = weeks. Unknown unit
  codes render as neutral windows without an assumed duration.
- Requires Paseo >= 0.22.4.
