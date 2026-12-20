---
title: "Half a jar: finding a one-in-ten NoClassDefFoundError in Android unit tests"
lang: en
categories: [Work]
tags: [testing, android, robolectric, ci, debugging]
---
Our Android unit tests failed in about one CI run in ten. The error never happened on our laptops. This is how we found the cause, and the small CI step that fixed it.

## Unit tests should not fail at random

Unit tests run on the JVM, with no phone and no network. They should give the same result every time. Ours didn't, so people often re-ran failed builds until they passed. When that becomes normal, people also re-run builds that failed for a real reason.

We found several separate causes. This post is about one of them.

## Step 1: make the failure easy to repeat

If a test fails only sometimes, you can't tell if a change fixed it. Maybe the next ten runs would have passed anyway.

So first we needed a number. We made a test branch that runs the unit test job many times at once, using a GitHub Actions matrix:

```yaml
jobs:
  unit-tests:
    strategy:
      fail-fast: false   # finish every run, so we can count the failures
      max-parallel: 10
      matrix:
        run: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]   # add more, up to 256
    steps:
      - uses: actions/checkout@v4
      - run: ./gradlew testDebugUnitTest
```

We ran the job 100 times. One error failed about 10 of the 100 runs:

```
java.lang.NoClassDefFoundError: android/os/Bundle
    at org.robolectric.RobolectricTestRunner.beforeTest(...)
    ...
Caused by: java.lang.ClassNotFoundException: couldn't load android.util.SparseArray
    ...
Caused by: java.io.EOFException
    at java.base/java.util.zip.ZipFile$ZipFileInputStream.read(...)
    ...
```

Now we had a clear goal: after the fix, none of the 100 runs should show this error.

## Step 2: read the last "Caused by"

The first line looks like a missing library. But the project setup is the same on every run, and 90 runs out of 100 were fine. So that wasn't it.

The last line tells the real story. An `EOFException` from `ZipFile` means a jar file ended too early. Part of the jar was missing.

Which jar has `android.os.Bundle` in a unit test? [Robolectric](https://robolectric.org/) runs Android code on the JVM. To do that, it uses a copy of Android in a jar called `android-all-instrumented`. It [downloads this jar](https://github.com/robolectric/robolectric/blob/robolectric-4.14.1/plugins/maven-dependency-resolver/src/main/java/org/robolectric/internal/dependency/MavenArtifactFetcher.java) from Maven Central **while the tests run**, and saves it in the local Maven folder, `~/.m2`.

On a laptop, this happens once, and the jar stays there. A new CI machine has an empty `~/.m2`, so it downloads the jar again on every run, in the middle of the tests.

## Step 3: turn on logging, then count

Robolectric can log what it does. We turned this on for all tests:

```kotlin
tasks.withType<Test>().configureEach {
    systemProperty("robolectric.logging.enabled", "true")
}
```

The logs showed each download:

```
INFO: Checksums validated, moving artifact org.robolectric:android-all-instrumented:14-robolectric-10818077-i7 to local maven directory
```

This line should appear once per run. We searched the test results of one run and found it **four times**, for the same jar.

That was the clue. Gradle runs unit tests in several Java processes at the same time. Each process starts Robolectric, sees no jar, and downloads it. So several processes were writing and reading the same file at the same time.

## Step 4: why the checksum check didn't help

Robolectric checks each download. It does three things, in this order:

1. Download the jar to a temporary folder.
2. Check that the jar is complete and correct (the checksum).
3. Move the jar into `~/.m2`.

The check happens before the move, and nothing checks the jar after it. Other processes only check that the file exists. A comment in the code says: "Assume that if the file exists in the local repository, it has been fetched successfully."

But a move between two different disks is really a copy, and on CI machines these two folders are often on different disks. While the copy runs, the jar exists but is not complete yet. If another process reads it then, it gets half a jar.

![Before: three test JVMs each download, write and read the same android-all jar in the shared ~/.m2. Any of them can read it while another is still writing it, get half a jar and fail with NoClassDefFoundError. After: a prefetch step downloads, verifies and renames the jar once, and the test JVMs only read it.](/assets/journal/diagrams/robolectric-prefetch.en.svg)

Robolectric uses a lock so that only one process downloads at a time. Later, we found a likely bug: the version we used deleted the lock file after each download, so two processes could get the lock at once. Robolectric has [fixed this](https://github.com/robolectric/robolectric/commit/c38318e990a011ecc4976c82e9448088b08e3bc1) in version 4.19, which is in beta.

We didn't need to know this to fix our builds. The logs already showed the problem: several processes were writing one shared file while the tests ran.

## Step 5: download once, before the tests

So we stopped downloading during the tests. A new CI step downloads the jars first, in one process. Then the tests only read complete jars. Robolectric's log now says "Found … in local maven repository" instead of downloading.

```yaml
- name: Download Robolectric jars
  run: ./scripts/prefetch-robolectric-jars.sh 14-robolectric-10818077-i7
- name: Unit tests
  run: ./gradlew testDebugUnitTest
```

**[Download the script](/assets/journal/files/prefetch-robolectric-jars.sh)**. It:

- downloads each jar and tries again if the network fails;
- checks the checksum, then moves the jar into place within the same folder, so the jar is never half-written;
- skips jars that are already there and correct;
- doesn't stop the build if a download fails. Robolectric then downloads the jar itself, as before.

Then we ran the job 100 times again. Before the fix, about 10 runs failed with this error. After the fix, none did.

## Two tips for the script

- **Run it as its own CI step.** Our first version was part of the test step and sometimes failed. As a separate step, it's easy to see when it fails.
- **Give it the exact versions Robolectric uses.** Our first version downloaded the newest jar for each Android version. But Robolectric may ask for an older one. For example, Robolectric 4.15 uses Android 15 build `12650502`, and Maven Central has newer builds. To find your versions, run the tests once on your laptop and look in `~/.m2/repository/org/robolectric/android-all-instrumented/`. If the CI log still shows Robolectric downloading during the tests, the list is out of date.

## What we learned

- **Measure first.** Running the job 100 times showed how often it failed, and later showed that the fix worked.
- **Read the last "Caused by".** The first error showed the symptom. The last one showed the cause.
- **Turn on logs and count.** "This line should appear once" is an easy thing to check.
- **Remove the cause.** We didn't try to make downloads during tests safe. We stopped downloading during tests.

This was one of several reasons why our unit tests failed. Another one stopped the CI machine itself: see [Too busy to answer](/posts/too-busy-to-answer/).
