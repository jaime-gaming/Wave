// repo.maven.apache.org rate-limits the shared CI runner (429s). Google's
// Maven Central mirror serves the same artifacts; keep Central as backstop.
pluginManagement { repositories { google(); maven("https://maven-central.storage-download.googleapis.com/maven2"); mavenCentral(); gradlePluginPortal() } }
dependencyResolutionManagement { repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS); repositories { google(); maven("https://maven-central.storage-download.googleapis.com/maven2"); mavenCentral() } }
rootProject.name = "WaveAndroid"
include(":app")
