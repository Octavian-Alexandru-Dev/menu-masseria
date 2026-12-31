import groovy.json.JsonSlurper

plugins {
    id("com.android.application")
}

// Tutto ciò che è di questo locale (indirizzi, nome, identificativo) arriva da
// site.config.js, lo stesso file del sito: qui non si scrive niente di suo.
val repoRoot = rootDir.parentFile
val siteJson = providers.exec {
    workingDir(repoRoot)
    commandLine("node", "--input-type=module", "-e", "import('./site.config.js').then((m) => console.log(JSON.stringify(m.default)))")
}.standardOutput.asText
@Suppress("UNCHECKED_CAST")
val site = JsonSlurper().parseText(siteJson.get()) as Map<String, Any?>
@Suppress("UNCHECKED_CAST")
val shell = site["androidApp"] as Map<String, String>
fun quoted(text: String) = "\"" + text.replace("\\", "\\\\").replace("\"", "\\\"") + "\""

// Solo per le prove (mai nella versione da installare): un altro indirizzo del
// menù, per esempio -PsiteUrl=http://localhost:6173/ con `adb reverse`.
val trialUrl = providers.gradleProperty("siteUrl")
val keystore = providers.environmentVariable("ANDROID_KEYSTORE_PATH").orNull?.takeIf { it.isNotBlank() }

// L'icona è quella del sito: una sola immagine da cambiare per un altro locale.
abstract class CopyIcon : DefaultTask() {
    @get:InputFile @get:PathSensitive(PathSensitivity.NONE) abstract val icon: RegularFileProperty
    @get:OutputDirectory abstract val into: DirectoryProperty

    @TaskAction fun copy() {
        val target = into.get().asFile.apply { deleteRecursively() }
        icon.get().asFile.copyTo(target.resolve("drawable-nodpi/app_logo.png"))
    }
}
val copyIcon = tasks.register<CopyIcon>("copyIcon") { icon.set(repoRoot.resolve("public/staff-icon-512.png")) }
androidComponents.onVariants { it.sources.res?.addGeneratedSourceDirectory(copyIcon, CopyIcon::into) }

android {
    namespace = "app.sala"
    compileSdk = 36

    defaultConfig {
        applicationId = shell.getValue("applicationId")
        minSdk = 26
        targetSdk = 36
        ndk { abiFilters += listOf("arm64-v8a", "armeabi-v7a") } // i telefoni: gli altri tipi peserebbero e basta
        versionCode = providers.environmentVariable("VERSION_CODE").orNull?.toInt() ?: 1
        versionName = providers.environmentVariable("VERSION_NAME").orNull ?: "0.0.1"
        resValue("string", "app_name", shell.getValue("name"))
        buildConfigField("String", "MENU_URL", quoted(site["url"] as String))
        buildConfigField("String", "SISTER_URLS", quoted(listOf(site["haccpUrl"], site["assistantUrl"]).filterNotNull().joinToString(" ")))
    }
    buildFeatures {
        buildConfig = true
        resValues = true
    }
    signingConfigs {
        if (keystore != null) create("release") {
            storeFile = file(keystore)
            storePassword = System.getenv("ANDROID_KEYSTORE_PASSWORD")
            keyAlias = System.getenv("ANDROID_KEY_ALIAS") ?: "sala"
            keyPassword = System.getenv("ANDROID_KEYSTORE_PASSWORD")
        }
    }
    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"))
            signingConfig = signingConfigs.findByName("release")
        }
        debug {
            applicationIdSuffix = ".prova"
            trialUrl.orNull?.let { buildConfigField("String", "MENU_URL", quoted(it)) }
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    lint {
        warningsAsErrors = false
        checkReleaseBuilds = true
    }
}

dependencies {
    implementation("androidx.activity:activity:1.12.4")
    implementation("androidx.core:core-ktx:1.18.0")
    implementation("androidx.webkit:webkit:1.15.0")
    implementation("com.google.mlkit:text-recognition:16.0.1") // legge le etichette, con il modello dentro l'app
    testImplementation("junit:junit:4.13.2")
    testImplementation("org.json:json:20250517")
}
