-- JVM memory caps for Judge0's Java language.
--
-- Judge0 runs every submission under isolate, which enforces an address-space
-- limit and starts the program with a clean environment. Java 13 sizes its
-- heap, code cache and metaspace from the host's physical RAM, so on a 24 GB
-- host it tries to reserve gigabytes and dies before javac even runs:
--
--   Error occurred during initialization of VM
--   Could not reserve enough space for 256000KB object heap
--
-- which Judge0 reports as status 6 (Compilation Error) in ~1 ms.
-- JAVA_TOOL_OPTIONS on the workers container does NOT help: isolate does not
-- pass the environment through. The flags must be part of the language's
-- compile/run commands.
--
-- With these flags the JVM fits in a 512 MB sandbox (Judge0's MAX_MEMORY_LIMIT).
-- The platform also sends at least 512 MB for Java submissions
-- (judge_service.JVM_MIN_MEMORY_KB).
--
-- Apply with:
--   docker exec -i rlabz-judge0-db psql -U judge0 -d judge0 < deploy/judge0-java-memory.sql
-- Re-applying is safe (idempotent UPDATE).

UPDATE languages
SET compile_cmd = '/usr/local/openjdk13/bin/javac %s -J-Xmx128m -J-XX:+UseSerialGC -J-XX:ReservedCodeCacheSize=24m -J-XX:MaxMetaspaceSize=48m Main.java',
    run_cmd = '/usr/local/openjdk13/bin/java -Xmx128m -XX:+UseSerialGC -XX:ReservedCodeCacheSize=24m -XX:MaxMetaspaceSize=48m -Xss512k Main'
WHERE id = 62;
