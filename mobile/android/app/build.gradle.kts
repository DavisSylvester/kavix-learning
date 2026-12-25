import java.util.Properties

plugins {
    id("com.android.application")
    id("kotlin-android")
    // The Flutter Gradle Plugin must be applied after the Android and Kotlin Gradle plugins.
    id("dev.flutter.flutter-gradle-plugin")
}

// Upload-key signing for Google Play. mobile/android/key.properties and the .jks it names are
// git-ignored; without them a release build falls back to the debug key (fine for local installs,
// rejected by Play).
val keystoreProperties: Properties = Properties()
val keystorePropertiesFile: File = rootProject.file("key.properties")
if (keystorePropertiesFile.exists()) {
    keystorePropertiesFile.inputStream().use { keystoreProperties.load(it) }
}

android {
    // Kotlin source package only; the installed app id is applicationId below.
    namespace = "ai.dsylvester.kavixlearning"
    compileSdk = flutter.compileSdkVersion
    ndkVersion = flutter.ndkVersion

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = JavaVersion.VERSION_17.toString()
    }

    defaultConfig {
        // Google Play package name: permanent once uploaded (ai.dsylvester.digest until the 2026-12-22 rename).
        applicationId = "ai.dsylvester.kavixlearning"
        // Owner's choice 2026-12-25: Android 16 (API 36) and newer only.
        minSdk = 36
        targetSdk = flutter.targetSdkVersion
        versionCode = flutter.versionCode
        versionName = flutter.versionName
        // Auth0 web auth: custom-scheme callback
        // kavixlearning://auth-mgmt-it.us.auth0.com/android/<applicationId>/callback
        manifestPlaceholders += mapOf(
            "auth0Domain" to "auth-mgmt-it.us.auth0.com",
            "auth0Scheme" to "kavixlearning",
        )
    }

    signingConfigs {
        if (keystorePropertiesFile.exists()) {
            create("upload") {
                keyAlias = keystoreProperties.getProperty("keyAlias")
                keyPassword = keystoreProperties.getProperty("keyPassword")
                storeFile = file(keystoreProperties.getProperty("storeFile"))
                storePassword = keystoreProperties.getProperty("storePassword")
            }
        }
    }

    buildTypes {
        release {
            signingConfig = if (keystorePropertiesFile.exists()) {
                signingConfigs.getByName("upload")
            } else {
                signingConfigs.getByName("debug")
            }
        }
    }
}

flutter {
    source = "../.."
}
