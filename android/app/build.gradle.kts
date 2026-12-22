plugins { id("com.android.application") }
android {
    namespace = "com.mysticchess.realms"
    compileSdk = 35
    defaultConfig {
        applicationId = "com.mysticchess.realms"
        minSdk = 26
        targetSdk = 35
        versionCode = 1
        versionName = "1.0.0"
    }
    compileOptions { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
    buildTypes { release { isMinifyEnabled = false } }
    // Le jeu web construit par « npm run build » (dossier dist) est embarqué tel quel dans l'APK.
    sourceSets["main"].assets.srcDir("../../dist")
}
