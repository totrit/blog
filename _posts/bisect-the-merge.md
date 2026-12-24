---
title: "Let git bisect find the merge that broke your app"
lang: en
categories: [Work]
tags: [debugging, git, testing, android]
---
How a failing UI test and `git bisect` found which of 47 merges broke our app.

## The bug

A new release of our Android app reached a quarter of users before customers reported it: on an invoice line item, change the quantity from 1 to 2, and it snaps back to 1. The same happened on quotes, bills and purchase orders.

The previous release was fine. Between the two sat 179 commits from 47 merged pull requests. None of them touched the quantity field.

Reading 47 pull requests for a cause you can't name is slow. Halving them is fast, if a machine can tell "good" from "bad" on its own. So the job split in two: write a test that fails on the bug, then let `git bisect` run it.

## Step 1: a test that fails on the bug

We started from an existing UI test that creates an invoice, and changed it to edit a line item's quantity.

The first version passed on the broken release. It typed the new quantity and checked the field at once. In the app, the value only reverted when focus *left* the field. Our manual steps had always moved on to the next field, so the test had to as well:

```kotlin
@Test
fun editedQuantityIsKept() {
    openNewInvoiceWithLineItem()

    composeRule.onNodeWithTag("quantity").performTextReplacement("2")
    composeRule.onNodeWithTag("unitPrice").performClick() // move focus away

    composeRule.onNodeWithTag("quantity").assertTextContains("2")
}
```

Now it failed on the new release and passed on the old one. That pair, one bad and one good, is all `git bisect` needs.

## Step 2: bisect by merge, not by commit

Plain `git bisect` can land on a half-finished commit inside a pull request that may not build. With `--first-parent`, Git stays on the main branch. In our case, that meant 47 merges to search instead of 179 commits.

![Three pull requests branch off main and merge back in. With --first-parent, Git tests the merges on main, not the individual commits on the branches.](/assets/journal/diagrams/bisect-first-parent.en.svg)

```sh
git bisect start --first-parent v3.229.0 v3.228.1   # bad, then good
git bisect run /tmp/bisect.sh
git bisect reset
```

`git bisect run` reads the script's exit code: 0 means good, 1 means bad, and 125 means "can't test this one, skip it". The test file isn't committed, so the script copies it in at each step and removes it afterwards, leaving a clean tree for the next checkout. The script itself lives outside the repository for the same reason.

```sh
#!/bin/sh
TEST=app/src/androidTest/java/com/example/invoice/QuantityEditTest.kt
cp /tmp/QuantityEditTest.kt "$TEST"
trap 'rm -f "$TEST"' EXIT

./gradlew :app:assembleDebug :app:assembleDebugAndroidTest || exit 125
./gradlew :app:connectedDebugAndroidTest \
  -Pandroid.testInstrumentationRunnerArguments.class=com.example.invoice.QuantityEditTest \
  || exit 1
```

Then we left it alone with an emulator running.

A pass ruled out that merge and everything before it. A failure ruled out everything after it. Git kept jumping to the middle of what was left.

To see how Git jumps back and forth, here's a sample run with 47 merges numbered from oldest to newest.

![Git tests merge 23 (bad), jumps back to 11 (good), then tries 17 (bad), 14 (good), 16 (bad) and 15 (good). That leaves 16 as the first bad merge.](/assets/journal/diagrams/bisect-search.en.svg)

After four tests, three merges could still be the first bad one: 15, 16 or 17. Git already knows 17 fails, so only 15 and 16 need testing. It tries 16 first. It fails. Then 15 passes, and that last *pass* pins the bug on 16.

## Step 3: read the answer

In our app, the first bad merge was the one that upgraded the Kotlin compiler.

No app code changed in that merge, which is why nobody suspected it. The new compiler let Compose skip re-running a few wrapper functions around the line item fields. The quantity field kept the value it was first given, and wrote it back when focus left. Once we knew which merge to look in, the cause was quick to find.

## What made it work

- **A test that fails for the right reason.** It has to fail on the bad version and pass on the good one. Check both by hand before starting the bisect.
- **Reproduce what users do, in order.** Our first test skipped the step that triggered the bug.
- **Bisect over merges.** Each step is a reviewed, buildable change, and the answer names a pull request and its author.
- **Let the script skip.** A commit that doesn't build says nothing about the bug. Exit 125 and move on.

The same recipe works for any regression with a known good version: write the failing test first, and a script does the searching.
