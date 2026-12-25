# 010. Count issued batches anonymously, always on

- Status: Superseded by [019](019-count-usage-anonymously-per-install.md)
- Date: 2026-12-08

## Context

The app runs on the user's device. We cannot see how many people use it. We need one number to show that the project is used, for open-source programs, sponsors and our own planning.

Full analytics (page views, sessions, device data) collect more than we need. They also need a consent banner in many regions.

An opt-in count gives a low and biased number, because most users never change defaults.

## Decision

The app sends one `batch_issued` event to the directory Worker (ADR [005](005-use-cloudflare-for-public-data.md)) each time a user issues a batch.
The event holds no personal data: no recipient data, no user ID, no device ID and no IP address in storage.
Each field in the event must be listed on the privacy page.
The count is always on. There is no setting to turn it off.
We disclose the count on first run and on the privacy page.

## Consequences

- We get a true count of issued batches with very little data.
- Users who block the request (for example, with a firewall) are not counted. The app must work when the request fails.
- Some users object to any data that they cannot turn off. The disclosure must be clear and the event must stay minimal.
- To add a field to the event, we must update the privacy page first.
- The count shows batches, not users. We cannot measure active users from it.
