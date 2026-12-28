import groovy.json.JsonSlurper
import javax.inject.Inject

plugins {
    id("com.android.application")
}

val repositoryRoot: File = rootProject.projectDir.parentFile

// Keep the Android version in step with package.json, e.g. 2.5.6 -> versionCode 20506.
@Suppress("UNCHECKED_CAST")
val packageInfo = JsonSlurper().parse(repositoryRoot.resolve("package.json")) as Map<String, Any>
val appVersion = packageInfo["version"] as String
val versionNumbers = Regex("^(\\d+)\\.(\\d+)\\.(\\d+)").find(appVersion)?.destructured?.toList()
    ?.map { it.toInt() }
    ?: throw GradleException("package.json version '$appVersion' must start with major.minor.patch")

android {
    namespace = "net.paintjs.android"
    compileSdk = 36
    buildToolsVersion = "36.0.0"

    defaultConfig {
        applicationId = "net.paintjs.android"
        minSdk = 26
        targetSdk = 36
        versionName = appVersion
        versionCode = versionNumbers[0] * 10000 + versionNumbers[1] * 100 + versionNumbers[2]
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    buildTypes {
        release {
            isMinifyEnabled = false
        }
    }
}

dependencies {
    implementation("androidx.webkit:webkit:1.18.0")
}

/**
 * Copies the production web build (pages-dist, created by `npm run android:web`)
 * and the Android platform adapter into the APK assets, and the app icon into
 * the launcher resources. Nothing generated here is committed.
 */
abstract class PrepareAndroidAssetsTask : DefaultTask() {
    @get:InputFiles
    @get:PathSensitive(PathSensitivity.RELATIVE)
    abstract val webBuild: ConfigurableFileCollection

    @get:InputFile
    @get:PathSensitive(PathSensitivity.NONE)
    abstract val platformAdapter: RegularFileProperty

    @get:InputFile
    @get:PathSensitive(PathSensitivity.NONE)
    abstract val launcherIcon: RegularFileProperty

    @get:OutputDirectory
    abstract val assetsOutput: DirectoryProperty

    @get:OutputDirectory
    abstract val resOutput: DirectoryProperty

    @get:Inject
    abstract val fileSystem: FileSystemOperations

    @TaskAction
    fun prepare() {
        val webRoot = webBuild.files.single()
        if (!webRoot.resolve("index.html").isFile) {
            throw GradleException("Missing web build in $webRoot. Run `npm run android:web` first.")
        }

        fileSystem.sync {
            from(webRoot) {
                exclude(".nojekyll", "robots.txt", "sitemap.xml")
            }
            from(platformAdapter) {
                rename { "paintjs-android.js" }
            }
            into(assetsOutput)
        }
        // Used by the adaptive icon in res/drawable/ic_launcher_foreground.xml.
        fileSystem.sync {
            from(launcherIcon) {
                rename { "ic_launcher_art.png" }
            }
            into(resOutput.dir("drawable-nodpi"))
        }
    }
}

val prepareAndroidAssets = tasks.register<PrepareAndroidAssetsTask>("prepareAndroidAssets") {
    webBuild.from(repositoryRoot.resolve("pages-dist"))
    platformAdapter.set(repositoryRoot.resolve("js/platform/android/android.js"))
    launcherIcon.set(repositoryRoot.resolve("assets/icon.png"))
}

androidComponents {
    onVariants { variant ->
        variant.sources.assets?.addGeneratedSourceDirectory(prepareAndroidAssets, PrepareAndroidAssetsTask::assetsOutput)
        variant.sources.res?.addGeneratedSourceDirectory(prepareAndroidAssets, PrepareAndroidAssetsTask::resOutput)
    }
}
