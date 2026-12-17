plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "uk.forthewynne.tvstreamer"
    compileSdk = 35

    defaultConfig {
        applicationId = "uk.forthewynne.tvstreamer"
        // Fire OS 5 (Android 5.1) and later, so older Fire TV sticks work too.
        minSdk = 22
        targetSdk = 35
        versionCode = 4
        versionName = "0.4.0"
    }

    // Release signing key: from environment variables (CI) or Gradle properties
    // (~/.gradle/gradle.properties locally). Releases must all use the same key, or Android
    // refuses to install one over another and users have to uninstall (losing pairing).
    fun signingValue(name: String): String? =
        System.getenv(name)?.takeIf { it.isNotBlank() } ?: (project.findProperty(name) as String?)
    val releaseKeystore = signingValue("TVSTREAMER_KEYSTORE")

    signingConfigs {
        if (releaseKeystore != null) {
            create("release") {
                storeFile = file(releaseKeystore)
                storePassword = signingValue("TVSTREAMER_KEYSTORE_PASSWORD")
                keyAlias = signingValue("TVSTREAMER_KEY_ALIAS")
                keyPassword = signingValue("TVSTREAMER_KEY_PASSWORD")
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            // Without the release key (e.g. a contributor's machine) fall back to the debug key,
            // so assembleRelease still works; such APKs can't upgrade official releases.
            signingConfig = if (releaseKeystore != null) signingConfigs.getByName("release")
                else signingConfigs.getByName("debug")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }
    lint {
        // Leanback apps target TV only; these phone-centric checks don't apply.
        disable += setOf("MissingLeanbackLauncher", "ImpliedTouchscreenHardware")
    }
}

dependencies {
    val media3 = "1.5.1"
    implementation("androidx.media3:media3-exoplayer:$media3")
    implementation("androidx.media3:media3-exoplayer-hls:$media3")
    implementation("androidx.media3:media3-exoplayer-dash:$media3")
    implementation("androidx.media3:media3-ui:$media3")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("org.nanohttpd:nanohttpd:2.3.1")

    testImplementation("junit:junit:4.13.2")
}
