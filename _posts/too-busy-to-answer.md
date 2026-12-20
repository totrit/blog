---
title: "Too busy to answer: why our CI runner lost communication with the server"
lang: en
categories: [Work]
tags: [testing, android, gradle, ci, debugging]
---
Some of our Android unit test jobs failed without a failing test. GitHub Actions just stopped them. This is how we found out what the machine was doing, and the three changes that fixed it.

This is the second post about making our unit tests stable. The first one, [Half a jar](/posts/half-a-jar/), was about a Robolectric jar that was only half written. We used a similar method here: make the failure easy to repeat, run the job many times, add logs, and count.

## A failure with no stack trace

The job ended with this message:

```
The self-hosted runner: <runner name> lost communication with the server.
Verify the machine is running and has a healthy network connection.
Anything in your workflow that terminates the runner process, starves it
for CPU/Memory, or blocks its network access can cause this error.
```

A runner is the machine that runs a CI job. A small program on it keeps talking to GitHub. If GitHub stops hearing from it, GitHub ends the job.

No test failed, and there was no stack trace to read. But this was one of the most common reasons our CI jobs failed. So the question was not "which test is wrong?" It was "what was the machine doing?"

## Step 1: find when it happens

We used the test branch from the first post, which runs the unit test job many times at once. We saw a pattern: the job failed when it had to compile a lot of code.

Most of the time, the remote build cache already has the compiled code, and the job only runs tests. When the cache doesn't have it, the same command compiles everything first, then runs the tests.

To test this idea, we turned off the build cache in the test branch, so every run had to compile everything:

```sh
./gradlew testDebugUnitTest --no-build-cache
```

With the cache off, almost every run showed the error. Now we could make the problem happen when we wanted, and check a fix quickly.

Our build settings were made for running tests: many test processes at once, with a lot of memory each. We thought these settings also made compiling use too much CPU and memory. Then the small runner program couldn't get enough time to answer GitHub.

So we split compiling and testing into two commands:

```yaml
- name: Compile
  run: ./gradlew testClasses assembleDebugUnitTest
- name: Unit tests
  run: ./gradlew testDebugUnitTest
```

This costs little. If the cache has everything, the compile step takes about 3 minutes. If it doesn't, the job has to compile anyway.

We ran the test branch again, still with the cache off. This time, 50 runs had no error. But later, we saw the error again, less often.

## Step 2: log the machine, not only the tests

We couldn't guess any more. We needed to see the machine at the moment it failed. So we printed a short system summary every minute while the tests ran:

```yaml
- name: Unit tests
  run: |
    (while true; do top -b -n 1 | head -5; sleep 60; done) &
    ./gradlew testDebugUnitTest
```

The first five lines of `top` show the CPU load and the memory use. When the runner loses contact, the last summary in the log shows what the machine looked like just before.

## Step 3: CPU first

The first failed run with logs showed this:

```
load average: 45.94, 39.49, 23.98
```

These three numbers are the average number of tasks that are running or waiting to run, over the last 1, 5 and 15 minutes. Our runner had 16 CPU cores. A load of 16 means every core is busy. A load of 46 means about 30 more tasks were waiting for a core. The runner program was one of the tasks in that line.

Why so many? We let each module start up to 15 test processes, and Gradle runs the tests of several modules at the same time. Each Java process also has several threads of its own, for example for garbage collection.

So we ran fewer tests at the same time. We removed the "15 test processes per module" setting, and limited Gradle to 10 workers:

```sh
./gradlew testDebugUnitTest --max-workers=10
```

The load went down to `22.06, 18.37, 9.98`. Better, but the error still happened sometimes.

## Step 4: then memory

So we read the logs of a failed run again, this time the memory line. Only 694.9 MB of the 32 GB of memory was free.

A tip if you do this: in `top`, "free" doesn't count the file cache, which Linux can give back when needed. "avail Mem" is a better number to watch. Both are in the first five lines.

When memory is almost full, the system spends its time looking for memory, and every process slows down. That includes the runner program. We looked at where the memory went:

- **Test processes.** Each one could grow to 16 GB, and each one started with 1 GB. With 10 of them, 10 GB was gone before the first test ran.
- **The Gradle daemon.** By default, Gradle keeps one process alive between commands, to make the next command faster. We think our daemon grew large while compiling, then stayed alive for the test command. A Java process rarely gives memory back to the system.

So we made each part smaller:

```kotlin
tasks.withType<Test>().configureEach {
    maxHeapSize = "4g"    // was 16g
    minHeapSize = "256m"  // was 1g
    jvmArgs("-XX:+UseParallelGC")
}
```

```yaml
- name: Compile
  run: ./gradlew testClasses assembleDebugUnitTest --no-daemon
- name: Unit tests
  run: ./gradlew testDebugUnitTest --max-workers=10 --no-daemon
```

`--no-daemon` gives each command a fresh Gradle process, so the large process from compiling ends before the tests start. `UseParallelGC` uses a simpler garbage collector than the default (G1). It has less overhead, and its longer pauses don't matter in unit tests.

Gradle recommends the daemon on CI too, because it saves time. For us, memory was more important than a few seconds.

Memory use went down by about 4 GB, and we haven't seen the error since.

![Three rounds. Round 1: the job failed when it had to compile a lot; we compiled first, then ran the tests; 50 runs passed, but the error came back. Round 2: the logs showed a CPU load of 46 on 16 cores; we ran fewer tests at the same time; the load went down to 22, but the error came back. Round 3: only 0.7 GB of 32 GB memory was free; we used smaller test heaps and no Gradle daemon; about 4 GB was saved, and the error has not been seen since.](/assets/journal/diagrams/runner-three-rounds.en.svg)

## We don't fully understand it

Of all the reasons our unit tests failed, this one is the least clear. We never saw the exact moment the runner program stopped answering. We only saw a busy machine just before. If the error comes back, the next thing we'll try is fewer workers again.

## What we learned

- **When the error comes from the CI system, look at the machine.** There was no test to debug.
- **Make it happen on purpose.** "It fails when it compiles" told us to turn off the cache. Then the error appeared in almost every run, and we could test each fix quickly.
- **Log the machine every minute.** The last summary before the failure was the most useful line in the log.
- **Fix one thing, then read the logs again.** We only looked at memory after the CPU fix wasn't enough.
- **Settings have side effects.** Settings for running tests also changed how much the compile step used.
