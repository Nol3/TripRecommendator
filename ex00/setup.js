#!/usr/bin/env node

const fs = require('fs');
const path = require('path');
const readline = require('readline');

const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
});

console.log('🚀 Configuración inicial de TripRecommendator\n');

// Verificar si ya existe el archivo .env
const envPath = path.join(__dirname, '.env');
if (fs.existsSync(envPath)) {
    console.log('⚠️  El archivo .env ya existe. ¿Quieres sobrescribirlo? (y/n)');
    rl.question('', (answer) => {
        if (answer.toLowerCase() === 'y' || answer.toLowerCase() === 'yes') {
            createEnvFile();
        } else {
            console.log('✅ Configuración cancelada. El archivo .env se mantiene sin cambios.');
            rl.close();
        }
    });
} else {
    createEnvFile();
}

function createEnvFile() {
    console.log('\n📝 Configurando variables de entorno...\n');

    const crypto = require('crypto');
    const envContent = `# Secreto de sesión (obligatorio para arrancar el servidor)
SESSION_SECRET=${crypto.randomBytes(32).toString('hex')}

# Servidor
PORT=3000
NODE_ENV=development

# GitHub OAuth (opcional: sin esto la app funciona, pero no hay inicio de sesión)
# Obtén estas credenciales en: https://github.com/settings/developers
# Callback de ejemplo: http://localhost:3000/api/auth/github/callback
GITHUB_CLIENT_ID=
GITHUB_CLIENT_SECRET=
CALLBACK_URL=http://localhost:3000/api/auth/github/callback
`;

    fs.writeFileSync(envPath, envContent);
    console.log('✅ Archivo .env creado exitosamente!');
    console.log('\n📋 Próximos pasos:');
    console.log('1. Opcional: añade credenciales de GitHub OAuth en .env');
    console.log('2. Ejecuta "npm run dev" para iniciar el servidor');
    console.log('3. Abre http://localhost:3000');

    rl.close();
}