const CONFIG = {
    canvasWidth: 800,
    canvasHeight: 600,
    fishCount: 10,
    startHunger: 20, // 0-100
    tempChangeRate: 0.05, 
    // TIEMPO REAL / TAMAGOTCHI
    // Tasas por milisegundo (ms)
    hungerRate: 100 / (12 * 60 * 60 * 1000), // 100 puntos en 12 horas
    growthTime: 7 * 24 * 60 * 60 * 1000, // 7 días para adulto
    wasteRate: 0.00000001 // Muy lento (Reducido 5x)
};

// Definición de sprites (Coordenadas aproximadas basadas en la descripción visual)
// IMPORTANTE: Ajustar estos valores según el tamaño real de spritesheet.png
const SPRITES = {
    fish: [
        { x: 0, y: 0, w: 0.5, h: 0.33 },   // Pez frame 1 (Arriba izquierda)
        { x: 0, y: 0.33, w: 0.5, h: 0.33 }, // Pez frame 2 (Centro izquierda)
        { x: 0, y: 0.66, w: 0.5, h: 0.33 }  // Pez frame 3 (Abajo izquierda)
    ],
    thermometers: {
        cold:   { x: 0.5, y: 0, w: 0.16, h: 0.5 },    // Azul
        normal: { x: 0.66, y: 0, w: 0.16, h: 0.5 },   // Naranja/Verde
        hot:    { x: 0.82, y: 0, w: 0.16, h: 0.5 }    // Rojo
    },
    foodBag: { x: 0.5, y: 0.5, w: 0.5, h: 0.5 }, // Bolsa de comida (Abajo derecha)
    foodPellet: { x: 0.6, y: 0.6, w: 0.05, h: 0.05 } // Un trozo pequeño recortado de la bolsa para usar como partícula
};

class Game {
    constructor() {
        this.canvas = document.getElementById('gameCanvas');
        this.ctx = this.canvas.getContext('2d');
        this.width = CONFIG.canvasWidth;
        this.height = CONFIG.canvasHeight;
        this.canvas.width = this.width;
        this.canvas.height = this.height;

        this.assets = {
            bg: new Image(),
            sprites: new Image(),
            shrimp: new Image()
        };
        
        this.loadedAssets = 0;
        this.lastTime = 0;
        
        // Estado del juego
        this.fishes = [];
        this.foods = [];
        this.shrimps = []; // Lista de camarones
        this.temperature = 'normal'; // 'cold', 'normal', 'hot'
        this.tempValue = 50; // 0-100. <30 cold, >70 hot
        this.oxygen = 100; // 0-100. < 30 dangerous
        
        // Parámetros de Calidad de Agua (Basados en FAO para Tilapia)
        // pH óptimo: 6.5 - 9.0
        // Amonio (NH3): < 0.1 mg/l ideal. > 2.0 tóxico
        // Nitritos (NO2): < 1.0 mg/l ideal. > 5.0 tóxico
        
        this.ph = 7.0; // Neutro ideal
        this.ammonia = 0.0; // Acumulación por residuos y peces
        this.nitrites = 0.0; // Producto de bacterias (no simuladas, simplificado)
        
        this.fearOfPlayer = 0; // 0-100. Reputación (Miedo global)
        this.avgStress = 0; // Estrés promedio de la colonia
        this.money = 100;
        
        this.mouse = { x: 0, y: 0 };
        this.lastSaveTime = Date.now();
        
        // Auto-guardado cada 30 segundos
        setInterval(() => this.saveGame(), 30000);
        
        this.init();
    }

    saveGame() {
        const gameState = {
            lastSaveTime: Date.now(),
            fishes: this.fishes.map(f => ({
                x: f.x, y: f.y,
                genes: f.genes,
                size: f.size,
                age: f.age,
                hunger: f.hunger,
                health: f.health,
                stress: f.stress
            })),
            water: {
                tempValue: this.tempValue,
                oxygen: this.oxygen,
                ph: this.ph,
                ammonia: this.ammonia,
                nitrites: this.nitrites,
                fearOfPlayer: this.fearOfPlayer
            },
            money: this.money
        };
        localStorage.setItem('tilapiaSave', JSON.stringify(gameState));
        console.log("Juego guardado");
    }

    loadGame() {
        const saveStr = localStorage.getItem('tilapiaSave');
        if (!saveStr) return false;

        try {
            const save = JSON.parse(saveStr);
            const now = Date.now();
            const timePassed = now - save.lastSaveTime; // ms pasados

            // Cargar estado del agua
            if (save.water) {
                this.tempValue = save.water.tempValue;
                this.oxygen = save.water.oxygen;
                this.ph = save.water.ph;
                this.ammonia = save.water.ammonia;
                this.nitrites = save.water.nitrites;
                this.fearOfPlayer = save.water.fearOfPlayer;
            }
            this.money = save.money || 100;

            // SIMULACIÓN OFFLINE
            console.log(`Simulando ${timePassed/1000} segundos offline...`);
            
            // Simular degradación de agua offline
            // Tasa aproximada de producción de desechos offline
            const wasteAccumulated = (save.fishes.length * CONFIG.wasteRate) * timePassed;
            this.ammonia += wasteAccumulated;
            
            // Recrear peces
            this.fishes = save.fishes.map(data => {
                const f = new Fish(this.width, this.height, data.genes, data.x, data.y);
                f.size = data.size;
                f.age = data.age + timePassed; // Envejecen offline
                f.hunger = data.hunger + (CONFIG.hungerRate * timePassed); // Les da hambre offline
                f.health = data.health;
                f.stress = data.stress;
                
                // Si pasaron mucho hambre offline, bajar salud
                if (f.hunger > 100) {
                    const starvingTime = f.hunger - 100; // Exceso
                    f.health -= starvingTime * 0.0001; // Daño por hambre acumulada
                    f.hunger = 100;
                }
                
                // Si el agua estaba tóxica, daño masivo
                if (this.ammonia > 2.0) {
                    f.health -= timePassed * 0.00001;
                }

                return f;
            });

            // Eliminar muertos offline
            this.fishes = this.fishes.filter(f => f.health > 0);

            return true;
        } catch (e) {
            console.error("Error cargando partida", e);
            return false;
        }
    }

    init() {
        // Definir callback de carga
        const onLoad = () => {
            this.loadedAssets++;
            if (this.loadedAssets === 3) {
                const loadingElement = document.getElementById('loading');
                if (loadingElement) loadingElement.style.display = 'none';
                this.startGame();
            }
        };

        // Asignar listeners antes de src para evitar condiciones de carrera
        this.assets.bg.onload = onLoad;
        this.assets.sprites.onload = onLoad;
        this.assets.shrimp.onload = onLoad;
        
        this.assets.bg.onerror = (e) => {
            console.error("Error cargando fondo", e);
            alert("Error cargando aquarium1.png. Asegúrate que el archivo existe.");
        };
        this.assets.sprites.onerror = (e) => {
            console.error("Error cargando sprites", e);
            alert("Error cargando spritesheet.png. Asegúrate que el archivo existe.");
        };
        this.assets.shrimp.onerror = (e) => {
            console.error("Error cargando camarón", e);
            // No bloqueamos si falla el camarón, pero avisamos
            alert("Error cargando camaron.png. Asegúrate que el archivo existe.");
            onLoad(); // Contamos como cargado para no bloquear
        };

        // Cargar imágenes
        this.assets.bg.src = 'aquarium1.png';
        this.assets.sprites.src = 'spritesheet.png';
        this.assets.shrimp.src = 'camaron.png';

        // Listeners
        this.canvas.addEventListener('mousedown', (e) => this.handleClick(e));
        this.canvas.addEventListener('mousemove', (e) => {
            const rect = this.canvas.getBoundingClientRect();
            this.mouse.x = e.clientX - rect.left;
            this.mouse.y = e.clientY - rect.top;
        });
    }

    startGame() {
        // Intentar cargar partida
        if (this.loadGame()) {
            console.log("Partida cargada exitosamente");
        } else {
            console.log("Nueva partida iniciada");
            // Crear peces iniciales
            for(let i=0; i<CONFIG.fishCount; i++) {
                this.fishes.push(new Fish(this.width, this.height));
            }
        }
        
        // Crear un camarón limpiador (siempre nuevo o cargar si se guardara)
        if (this.shrimps.length === 0) {
             this.shrimps.push(new Shrimp(this.width, this.height));
        }

        // Iniciar loop
        requestAnimationFrame((ts) => this.loop(ts));
    }

    handleClick(e) {
        const rect = this.canvas.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;

        // Zona del termómetro (Esquina superior derecha)
        if (x > this.width - 100 && y < 150) {
            // Ajustar temperatura (ciclo simple para demo)
            this.tempValue += 20;
            if (this.tempValue > 100) this.tempValue = 10;
        } 
        // Zona del botón de Oxígeno (Debajo del termómetro)
        else if (x > this.width - 100 && y >= 200 && y < 250) {
            this.oxygen += 20;
            if (this.oxygen > 100) this.oxygen = 100;
        }
        // Zona del botón de Cambio de Agua (Debajo del Oxígeno)
        else if (x > this.width - 100 && y >= 260 && y < 300) {
            // Cambio de agua: Reduce tóxicos drásticamente
            this.ammonia *= 0.1; // Elimina 90%
            this.nitrites *= 0.1;

            // EFECTO NEGATIVO: Asusta a los peces (Mecánica de estrés por manipulación)
            this.fearOfPlayer = Math.min(this.fearOfPlayer + 30, 100); // Sube miedo global considerablemente
            this.fishes.forEach(f => f.scare(3000)); // Todos se asustan 3 segundos
        }
        else {
            // Verificar si se hizo clic en un pez (para asustarlo)
            let fishClicked = false;
            // Iterar al revés para detectar primero los que están "encima" (dibujados al final)
            for (let i = this.fishes.length - 1; i >= 0; i--) {
                const fish = this.fishes[i];
                // Comprobar distancia al centro del pez (aprox)
                // Ajustar coordenadas: fish.x es esquina superior izquierda del sprite
                const centerX = fish.x + fish.size / 2;
                const centerY = fish.y + fish.size / 2; // Ajuste visual ya que el sprite es rectangular
                const dx = centerX - x;
                const dy = centerY - y;
                const dist = Math.sqrt(dx*dx + dy*dy);
                
                // Radio de clic aprox (mitad del tamaño)
                if (dist < fish.size / 2) {
                    fish.scare(2000); // Asustar por 2 segundos (2000ms)
                    this.fearOfPlayer = Math.min(this.fearOfPlayer + 10, 100); // Aumentar miedo global
                    fishClicked = true;
                    break; // Solo asustar a uno por clic
                }
            }

            if (!fishClicked) {
                // Soltar comida si no se hizo clic en nada más
                this.dropFood(x, y);
            }
        }
    }

    dropFood(x, y) {
        // Limitar comida en pantalla
        if (this.foods.length < 10) {
            this.foods.push(new Food(x, y));
        }
    }

    update(dt) {
        // Limitar dt para evitar saltos locos (max 50ms)
        if (dt > 50) dt = 50;

        // Actualizar temperatura
        this.updateTemperature(dt);

        // Actualizar oxígeno (Consumo por peces)
        // Cada pez consume un poco, más si son grandes
        // Tasa base de recuperación natural muy lenta (intercambio gaseoso superficie)
        let oxygenConsumption = 0;
        let wasteProduction = 0; // Producción de amonio

        this.fishes.forEach(f => {
            oxygenConsumption += (f.size / 100) * 0.0005;
            wasteProduction += (f.size / 100) * 0.00001; // Peces producen amonio al respirar/excretar (Reducido 10x)
        });
        
        this.oxygen -= oxygenConsumption * dt;
        // Pequeña recuperación natural
        this.oxygen += 0.0001 * dt; 
        
        if (this.oxygen < 0) this.oxygen = 0;
        if (this.oxygen > 100) this.oxygen = 100;

        // Actualizar Calidad de Agua (FAO)
        // Amonio sube por peces y comida no comida (residuos)
        // Los residuos generan MUCHO amonio
        let residueCount = 0;
        this.foods.forEach(f => { if (!f.active && !f.eaten) residueCount++; });
        
        this.ammonia += (wasteProduction + (residueCount * 0.00005)) * dt; // Residuo reducido 10x
        
        // Ciclo del nitrógeno simplificado: Amonio -> Nitritos -> (fuera de pantalla)
        // Convertimos parte del amonio en nitritos lentamente
        const nitrificationRate = 0.0001;
        const converted = this.ammonia * nitrificationRate * dt;
        this.ammonia -= converted;
        this.nitrites += converted;
        
        // Limites físicos
        if (this.ammonia < 0) this.ammonia = 0;
        if (this.nitrites < 0) this.nitrites = 0;

        // Disminuir miedo global con el tiempo (se calman si no los molestas)
        this.fearOfPlayer = Math.max(this.fearOfPlayer - 1 * (dt/1000), 0); // Baja 1 punto por segundo

        // Recolectar nuevos peces nacidos
        const newFishes = [];
        const maxFish = 50; // Límite de población

        // Actualizar peces
        let totalStress = 0;
        this.fishes.forEach(fish => {
            // Solo permitir reproducción si no hemos llegado al límite
            const allowRepro = this.fishes.length + newFishes.length < maxFish;
            // Pasar parámetros de calidad de agua
            const waterQuality = { ph: this.ph, ammonia: this.ammonia, nitrites: this.nitrites };
            const baby = fish.update(dt, this.width, this.height, this.foods, this.temperature, this.fishes, allowRepro, this.oxygen, this.mouse, this.fearOfPlayer, waterQuality);
            if (baby) newFishes.push(baby);
            totalStress += fish.stress;
        });
        
        if (this.fishes.length > 0) {
            this.avgStress = totalStress / this.fishes.length;
        } else {
            this.avgStress = 0;
        }
        
        // Añadir nuevos peces
        this.fishes.push(...newFishes);

        // Eliminar peces comidos (inactivos)
        this.fishes = this.fishes.filter(fish => fish.active);

        // Actualizar comida
        this.foods.forEach((food, index) => {
            food.update(dt, this.height);
            // La comida ya no desaparece, se queda como residuo si active es true pero y > fondo
            if (!food.active && food.eaten) {
                this.foods.splice(index, 1);
            }
        });
        
        // Actualizar camarones
        this.shrimps.forEach(shrimp => {
            shrimp.update(dt, this.width, this.height, this.foods, this.mouse);
        });
    }

    updateTemperature(dt) {
        // La temperatura fluctúa lentamente
        // this.tempValue += (Math.random() - 0.5) * CONFIG.tempChangeRate;
        // Clamp
        if (this.tempValue < 0) this.tempValue = 0;
        if (this.tempValue > 100) this.tempValue = 100;

        if (this.tempValue < 30) this.temperature = 'cold';
        else if (this.tempValue > 70) this.temperature = 'hot';
        else this.temperature = 'normal';
    }

    draw() {
        this.ctx.clearRect(0, 0, this.width, this.height);

        // 1. Fondo
        this.ctx.drawImage(this.assets.bg, 0, 0, this.width, this.height);

        // 2. Comida
        this.foods.forEach(food => food.draw(this.ctx, this.assets.sprites));

        // 3. Camarones (detrás de los peces)
        this.shrimps.forEach(shrimp => shrimp.draw(this.ctx, this.assets.shrimp));

        // 4. Peces
        this.fishes.forEach(fish => fish.draw(this.ctx, this.assets.sprites));

        // 5. UI - Temperatura
        this.drawUI();
    }

    drawUI() {
        // Dibujar termómetro
        let tempSpriteDef;
        if (this.temperature === 'cold') tempSpriteDef = SPRITES.thermometers.cold;
        else if (this.temperature === 'normal') tempSpriteDef = SPRITES.thermometers.normal;
        else tempSpriteDef = SPRITES.thermometers.hot;

        const sw = this.assets.sprites.width;
        const sh = this.assets.sprites.height;

        // Dibujar el termómetro en la esquina superior derecha
        this.ctx.drawImage(
            this.assets.sprites,
            tempSpriteDef.x * sw, tempSpriteDef.y * sh, tempSpriteDef.w * sw, tempSpriteDef.h * sh,
            this.width - 80, 20, 60, 150
        );

        // Texto de estado
        this.ctx.fillStyle = 'white';
        this.ctx.font = '20px Arial';
        this.ctx.fillText(`Temp: ${Math.floor(this.tempValue)}°C`, this.width - 100, 190);
        
        // Instrucciones
        this.ctx.font = '16px Arial';
        this.ctx.fillText("Click en el agua: Alimentar", 10, 30);
        this.ctx.fillText("Click en termómetro: Calentar", 10, 50);
        this.ctx.fillText("Click en botón azul: Oxigenar", 10, 70);
        this.ctx.fillText("Click en botón verde: Cambiar Agua", 10, 90);

        // Barra de Oxígeno
        this.ctx.fillStyle = '#00008B'; // DarkBlue
        this.ctx.fillRect(this.width - 80, 200, 60, 40);
        this.ctx.fillStyle = 'white';
        this.ctx.font = '14px Arial';
        this.ctx.fillText("O2", this.width - 60, 225);

        // Botón de Cambio de Agua
        this.ctx.fillStyle = '#2E8B57'; // SeaGreen
        this.ctx.fillRect(this.width - 80, 260, 60, 40);
        this.ctx.fillStyle = 'white';
        this.ctx.font = '12px Arial';
        this.ctx.fillText("Cambio", this.width - 75, 275);
        this.ctx.fillText("Agua", this.width - 70, 290);

        // Barra de Estrés (Stress)
        this.ctx.fillStyle = '#800080'; // Purple
        this.ctx.fillRect(this.width - 80, 320, 60, 40);
        this.ctx.fillStyle = 'white';
        this.ctx.font = '12px Arial';
        this.ctx.fillText("Estrés", this.width - 75, 345);

        // Barra de progreso de O2
        this.ctx.fillStyle = '#444';
        this.ctx.fillRect(this.width - 20, 200, 10, 150); // Fondo barra
        
        // Nivel de O2 (Azul claro)
        const o2Height = (this.oxygen / 100) * 150;
        this.ctx.fillStyle = '#00BFFF';
        this.ctx.fillRect(this.width - 20, 200 + (150 - o2Height), 10, o2Height);

        // Barra de progreso de Estrés (a la izquierda de O2)
        this.ctx.fillStyle = '#444';
        this.ctx.fillRect(this.width - 40, 200, 10, 150); // Fondo barra
        
        // Nivel de Estrés (Degradado de amarillo a rojo)
        const stressHeight = (this.avgStress / 100) * 150;
        if (this.avgStress < 50) this.ctx.fillStyle = '#FFFF00'; // Yellow
        else this.ctx.fillStyle = '#FF4500'; // OrangeRed
        
        this.ctx.fillRect(this.width - 40, 200 + (150 - stressHeight), 10, stressHeight);

        // Mostrar Reputación / Miedo
        this.ctx.fillStyle = 'white';
        this.ctx.font = '16px Arial';
        let status = "Tranquilos";
        if (this.fearOfPlayer > 20) status = "Nerviosos";
        if (this.fearOfPlayer > 50) status = "Asustados";
        if (this.fearOfPlayer > 80) status = "Aterrorizados";
        
        this.ctx.fillText(`Estado: ${status}`, 10, this.height - 20);
        this.ctx.fillText(`Miedo: ${Math.floor(this.fearOfPlayer)}%`, 10, this.height - 40);

        // Mostrar Calidad de Agua
        this.ctx.fillText(`NH3: ${this.ammonia.toFixed(2)}`, 150, this.height - 20);
        this.ctx.fillText(`NO2: ${this.nitrites.toFixed(2)}`, 150, this.height - 40);
        
        // Alerta tóxica
        if (this.ammonia > 1.0 || this.nitrites > 2.0) {
            this.ctx.fillStyle = 'red';
            this.ctx.fillText("¡AGUA TÓXICA!", 250, this.height - 30);
        }
    }

    loop(timestamp) {
        const dt = timestamp - this.lastTime;
        this.lastTime = timestamp;

        this.update(dt);
        this.draw();

        requestAnimationFrame((ts) => this.loop(ts));
    }
}

class Fish {
    constructor(gameW, gameH, genes = null, x = null, y = null) {
        this.x = x !== null ? x : Math.random() * (gameW - 100);
        this.y = y !== null ? y : Math.random() * (gameH - 100) + 50;
        
        // Genes y características heredables
        this.genes = genes || {
            maxSpeed: 0.1 + Math.random() * 0.1, // Velocidad máxima
            maxSize: 80 + Math.random() * 60,    // Tamaño adulto final
            metabolism: 0.03 + Math.random() * 0.04, // Qué tan rápido le da hambre
            recoveryRate: 0.01 + Math.random() * 0.02, // Recuperación pasiva
            colorHue: Math.random() * 360 // Variación de color (si pudiéramos aplicar filtro)
        };

        this.vx = (Math.random() - 0.5) * this.genes.maxSpeed;
        this.vy = (Math.random() - 0.5) * (this.genes.maxSpeed * 0.5);
        
        // Si nace, nace pequeño
        this.age = 0;
        this.isAdult = false;
        this.size = genes ? 30 : this.genes.maxSize * 0.5; // Si tiene genes (nace), es pequeño. Si no (inicio), es mediano.
        
        this.hunger = CONFIG.startHunger; 
        this.health = 100;
        this.active = true; // Para saber si sigue existiendo (no ha sido comido)
        
        this.reproCooldown = 0; // Tiempo para volver a reproducirse
        this.scaredTimer = 0; // Tiempo que permanece asustado (por clic)
        this.stress = 0; // Nivel de estrés individual (0-100)

        this.frameTimer = 0;
        this.currentFrame = 0;
        this.facingRight = Math.random() > 0.5;
        this.state = 'idle'; // idle, seeking_food, seeking_mate, dead
    }

    scare(duration) {
        this.scaredTimer = duration;
    }

    update(dt, gameW, gameH, foods, tempState, allFishes, allowRepro, oxygenLevel, mousePos, globalFear, waterQuality) {
        if (this.state === 'dead') {
            this.vy = 0.05; 
            this.y += this.vy * dt;
            return null;
        }

        this.age += dt;
        if (this.reproCooldown > 0) this.reproCooldown -= dt;
        if (this.scaredTimer > 0) this.scaredTimer -= dt;

        // Calcular Estrés
        this.calculateStress(oxygenLevel, globalFear, waterQuality);

        // Crecimiento
        if (this.size < this.genes.maxSize) {
            // Crecimiento MUY lento: Tardar aprox 5 minutos (300000ms) en alcanzar tamaño máximo
            // La tasa es (TamañoObjetivo / Tiempo) * dt
            const growthRate = (this.genes.maxSize / 300000); 
            this.size += growthRate * dt; 
            
            if (this.size > this.genes.maxSize * 0.8) {
                this.isAdult = true;
            }
        }

        // Hambre
        this.hunger += this.genes.metabolism;
        if (this.hunger > 100) {
            this.health -= 0.1;
            this.hunger = 100;
        }

        // Recuperación Pasiva
        if (this.hunger < 50 && tempState === 'normal' && this.health < 100 && oxygenLevel > 50) {
            this.health += this.genes.recoveryRate;
            if (this.health > 100) this.health = 100;
        }

        // Temperatura daño
        if (tempState !== 'normal') {
            this.health -= 0.05;
        }

        // Oxígeno
        if (oxygenLevel < 5) { // < 0.5 mg/l (Muy extremo)
            this.health -= 0.005 * dt; // Asfixia
        }

        // Amonio > 4.0 LETAL (Extremadamente alto)
        if (waterQuality && waterQuality.ammonia > 4.0) {
            this.health -= 0.002 * dt; 
        }
        // Nitritos > 5.0 peligroso
        if (waterQuality && waterQuality.nitrites > 2.0) {
            this.health -= 0.01 * (waterQuality.nitrites);
        }

        if (this.health <= 0) {
            this.state = 'dead';
            return null;
        }

        // Comportamiento
        let target = null;
        let action = 'idle';

        // 0. Prioridad MÁXIMA: Miedo al cursor (Huida a la gruta)
        // Calcular distancia al ratón
        const dxM = this.x - mousePos.x;
        const dyM = this.y - mousePos.y;
        const distM = Math.sqrt(dxM*dxM + dyM*dyM);
        
        // VALENTÍA: Solo los peces pequeños huyen (menores a 60px o 70% de adulto aprox)
        // Los grandes (adultos) ignoran el ratón fuera de la cueva, A MENOS que se les haya hecho clic (scaredTimer > 0)
        // O si el MIEDO GLOBAL es muy alto
        
        // Umbral de tamaño para tener miedo:
        // Si globalFear es 0 -> umbral 60 (solo pequeños)
        // Si globalFear es 50 -> umbral 110 (medianos y grandes)
        // Si globalFear es 100 -> umbral 210 (todos)
        const fearSizeThreshold = 60 + (globalFear * 1.5);
        
        // Distancia de detección aumenta con el miedo
        const detectionDist = 150 + globalFear;

        const isSmallEnoughToScare = this.size < fearSizeThreshold;
        const isScared = (distM < detectionDist && isSmallEnoughToScare) || (this.scaredTimer > 0);

        if (isScared) { 
             this.state = 'fleeing';
             
             // Huir del ratón (Scatter)
             const dxOut = this.x - mousePos.x;
             const dyOut = this.y - mousePos.y;
             const angleOut = Math.atan2(dyOut, dxOut) + (Math.random() - 0.5); 
             
             const panicSpeed = this.genes.maxSpeed * 4;
             this.vx = Math.cos(angleOut) * panicSpeed;
             this.vy = Math.sin(angleOut) * panicSpeed;

        } else if (oxygenLevel < 30) {
             // Comportamiento de Emergencia: Falta de Oxígeno
             // Si hay poco oxígeno, los peces suben a la superficie y boquean
             // Ir a la superficie (Zona Y < 100)
             if (this.y > 80) {
                 this.vy = -0.1; // Subir
                 this.vx *= 0.9; // Frenar movimiento horizontal
             } else {
                 // Mantenerse en superficie
                 this.vy = (Math.random() - 0.5) * 0.02;
                 this.vx = (Math.random() - 0.5) * 0.05;
             }
             this.state = 'gasping';
        } else {
             this.state = 'idle'; // Reset state if oxygen is good
             
             // 1. Prioridad: Comida (si tiene hambre)
             if (this.hunger > 30) {
                // ... lógica de comida normal ...
                let closestDist = 10000;
                
                // Buscar pellets
                if (foods.length > 0) {
                    for (const food of foods) {
                        const dx = food.x - this.x;
                        const dy = food.y - this.y;
                        const distSq = dx*dx + dy*dy; 
                        
                        if (distSq < 160000 && distSq < closestDist) { // 400^2
                            closestDist = distSq;
                            target = food;
                            action = 'food';
                        }
                    }
                }

                // Buscar crías (Canibalismo)
                // Si es adulto y tiene bastante hambre (> 40)
                if (this.isAdult && this.hunger > 40) {
                     for (const other of allFishes) {
                         // Comer si es muy pequeño (menos de 40% del tamaño propio) y está vivo
                         if (other !== this && other.active && other.state !== 'dead' && other.size < this.size * 0.4) {
                             const dx = other.x - this.x;
                             const dy = other.y - this.y;
                             const distSq = dx*dx + dy*dy;
                             
                             // Si la cría está más cerca que la comida anterior (o no había comida)
                             if (distSq < 160000 && distSq < closestDist) {
                                 closestDist = distSq;
                                 target = other;
                                 action = 'hunt';
                                 // No hacemos break aquí para buscar la presa más cercana posible
                             }
                         }
                     }
                }
             }

             // 2. Reproducción (si está sano, lleno y adulto)
             if (!target && allowRepro && this.isAdult && this.hunger < 40 && this.health > 80 && this.reproCooldown <= 0) {
                 // Buscar pareja
                 let closestDist = 10000;
                 // Optimización: usar for...of para poder hacer break si es necesario, aunque aquí buscamos el más cercano
                 for (const other of allFishes) {
                     if (other !== this && other.isAdult && other.state !== 'dead' && other.reproCooldown <= 0) {
                         const dx = other.x - this.x;
                         const dy = other.y - this.y;
                         const distSq = dx*dx + dy*dy;
                         
                         if (distSq < 90000 && distSq < closestDist) { // 300^2
                             closestDist = distSq;
                             target = other;
                             action = 'mate';
                             break; // Optimización: Quedarse con el primer candidato válido para ahorrar CPU
                         }
                     }
                 }
             }
        }

        if (target) {
            // ... (lógica existente de movimiento hacia target)
            // SOLO ejecutar movimiento si NO estamos huyendo
            if (this.state !== 'fleeing') {
                const dx = target.x - this.x;
                const dy = target.y - this.y;
                const angle = Math.atan2(dy, dx);
                const speed = action === 'mate' ? this.genes.maxSpeed * 0.8 : this.genes.maxSpeed * 1.5;
                
                this.vx = Math.cos(angle) * speed;
                this.vy = Math.sin(angle) * speed;
                
                const distSq = dx*dx + dy*dy;

                if (distSq < 900) { // 30^2
                    if (action === 'food') {
                        target.active = false;
                        this.hunger -= 30;
                        if (this.hunger < 0) this.hunger = 0;
                        // Recuperar vida al comer
                        this.health += 10;
                        if (this.health > 100) this.health = 100;
                    } else if (action === 'hunt') {
                        // Comer presa
                        target.active = false; // Desaparece inmediatamente
                        target.state = 'dead';
                        
                        // Beneficio grande por comer presa viva
                        this.hunger -= 60; 
                        if (this.hunger < 0) this.hunger = 0;
                        this.health += 30;
                        if (this.health > 100) this.health = 100;
                    } else if (action === 'mate') {
                        // Reproducción
                        this.reproCooldown = 5000; // 5 segundos cooldown
                        target.reproCooldown = 5000;
                        
                        // Mutación genética
                        const babyGenes = {
                            maxSpeed: (this.genes.maxSpeed + target.genes.maxSpeed) / 2 + (Math.random()-0.5)*0.02,
                            maxSize: (this.genes.maxSize + target.genes.maxSize) / 2 + (Math.random()-0.5)*10,
                            metabolism: (this.genes.metabolism + target.genes.metabolism) / 2 + (Math.random()-0.5)*0.01,
                            recoveryRate: (this.genes.recoveryRate + target.genes.recoveryRate) / 2 + (Math.random()-0.5)*0.005,
                            colorHue: (this.genes.colorHue + target.genes.colorHue) / 2 + (Math.random()-0.5)*20
                        };
                        
                        return new Fish(gameW, gameH, babyGenes, this.x, this.y);
                    }
                }
            }
        } else {
            // Movimiento aleatorio (solo si no está boqueando NI huyendo)
            if (this.state !== 'gasping' && this.state !== 'fleeing') {
                if (Math.random() < 0.02) {
                    this.vx += (Math.random() - 0.5) * 0.2;
                    this.vy += (Math.random() - 0.5) * 0.2;
                }
                // Limitar velocidad
                if (Math.abs(this.vx) > this.genes.maxSpeed) this.vx *= 0.9;
                if (Math.abs(this.vy) > this.genes.maxSpeed) this.vy *= 0.9;
            }
        }

        // Aplicar movimiento
        this.x += this.vx * dt;
        this.y += this.vy * dt;

        // Rebote paredes
        if (this.x < 0) { this.x = 0; this.vx *= -1; }
        if (this.x > gameW - this.size) { this.x = gameW - this.size; this.vx *= -1; }
        if (this.y < 50) { this.y = 50; this.vy *= -1; } 
        if (this.y > gameH - this.size) { this.y = gameH - this.size; this.vy *= -1; }

        // Orientación
        if (this.vx > 0) this.facingRight = true;
        if (this.vx < 0) this.facingRight = false;

        // Animación
        this.frameTimer += dt;
        if (this.frameTimer > 200) {
            this.frameTimer = 0;
            this.currentFrame = (this.currentFrame + 1) % 3;
        }
        
        return null;
    }

    calculateStress(oxygenLevel, globalFear, waterQuality) {
        let s = 0;
        // 1. Hambre (0-100) -> Tolerantes hasta hambre severa (Casi nada de estrés)
        if (this.hunger > 90) s += (this.hunger - 90) * 0.5;
        
        // 2. Oxígeno bajo (0-100) -> Muy resistentes (Tilapia aguanta poco O2)
        // Solo se estresan si es crítico (< 5)
        if (oxygenLevel < 5) s += (5 - oxygenLevel) * 2;
        
        // 3. Calidad de agua (FAO - Ajustado para alta resistencia - "Charco Verde")
        if (waterQuality) {
            // Amonio > 5.0 (Tóxico extremo)
            if (waterQuality.ammonia > 5.0) s += (waterQuality.ammonia - 5.0) * 5;
            // Nitritos > 10.0 (Tóxico extremo)
            if (waterQuality.nitrites > 10.0) s += (waterQuality.nitrites - 10.0) * 5;
            // pH muy ácido o muy básico (Extremos totales)
            if (waterQuality.ph < 4.0) s += (4.0 - waterQuality.ph) * 10;
            if (waterQuality.ph > 11.0) s += (waterQuality.ph - 11.0) * 10;
        }
        
        // 4. Miedo (Reputación y Susto inmediato)
        // Reducido drásticamente el impacto del miedo global
        s += globalFear * 0.1; 
        if (this.scaredTimer > 0) s += 20; // Susto momentáneo reducido
        
        // 5. Salud baja
        if (this.health < 50) s += (50 - this.health) * 0.2;

        // Clamp
        if (s > 100) s = 100;
        this.stress = s;
    }

    draw(ctx, spritesImg) {
        const sw = spritesImg.width;
        const sh = spritesImg.height;
        const frameDef = SPRITES.fish[this.currentFrame];

        ctx.save();
        
        // Posición centro del pez
        ctx.translate(this.x + this.size/2, this.y + this.size/2);
        
        if (!this.facingRight) {
            ctx.scale(-1, 1);
        }

        if (this.state === 'dead') {
            ctx.scale(1, -1); // Panza arriba
        } else if (this.state === 'gasping') {
            // Rotar -45 grados (boquear hacia arriba)
            // Si mira a la derecha, rotar -45 (CCW). Si mira a la izquierda (flip H), rotar 45
            ctx.rotate(-Math.PI / 4); 
        }

        // Dibujar pez
        // Nota: frameDef usa porcentajes (0-1), multiplicamos por ancho/alto real de la imagen
        try {
            ctx.drawImage(
                spritesImg,
                frameDef.x * sw, frameDef.y * sh, frameDef.w * sw, frameDef.h * sh,
                -this.size/2, -this.size/2, this.size, this.size * 0.6 // Aspect ratio aprox
            );
        } catch (e) {
            // Fallback visual si falla el recorte o imagen
            ctx.fillStyle = 'gray';
            ctx.fillRect(-this.size/2, -this.size/2, this.size, this.size * 0.6);
        }

        ctx.restore();

        // Barra de vida (debug/simple ui)
        if (this.state !== 'dead') {
            ctx.fillStyle = 'red';
            ctx.fillRect(this.x, this.y - 10, this.size, 5);
            ctx.fillStyle = 'green';
            ctx.fillRect(this.x, this.y - 10, this.size * (this.health/100), 5);
        }
    }
}

class Food {
    constructor(x, y) {
        this.x = x;
        this.y = y;
        this.active = true;
        this.eaten = false; // Nuevo estado: comido por pez o camarón
    }

    update(dt, gameH) {
        // Si ya tocó fondo, se queda ahí
        if (this.y < gameH - 20) {
            this.y += 0.1 * dt; // Caer
        }
        // No desactivamos active aquí, dejamos que se acumule en el fondo hasta ser comido
    }

    draw(ctx, spritesImg) {
        if (!this.active && this.eaten) return;
        
        const sw = spritesImg.width;
        const sh = spritesImg.height;
        
        ctx.fillStyle = '#8B4513';
        ctx.beginPath();
        ctx.arc(this.x, this.y, 5, 0, Math.PI * 2);
        ctx.fill();
    }
}

class Shrimp {
    constructor(gameW, gameH) {
        this.x = Math.random() * gameW;
        this.y = gameH - 40; // En el fondo
        this.vx = (Math.random() - 0.5) * 0.05; // Lento
        this.size = 40;
        this.facingRight = Math.random() > 0.5;
    }

    update(dt, gameW, gameH, foods, mousePos) {
        // Movimiento básico de patrulla en el fondo
        this.x += this.vx * dt;

        // Huida del ratón (Camarón asustadizo)
        const dxM = this.x - mousePos.x;
        const dyM = this.y - mousePos.y;
        const distM = Math.sqrt(dxM*dxM + dyM*dyM);
        
        if (distM < 100) {
            // Huir rápido
            const speed = 0.2; // Rápido
            if (dxM > 0) this.vx = speed;
            else this.vx = -speed;
        } else {
             // Velocidad normal si no hay peligro
             // Limitar velocidad máxima de patrulla
             if (Math.abs(this.vx) > 0.05) this.vx *= 0.95;
        }

        // Rebote paredes
        if (this.x < 0) { this.x = 0; this.vx *= -1; }
        if (this.x > gameW - this.size) { this.x = gameW - this.size; this.vx *= -1; }
        
        // Orientación
        if (this.vx > 0) this.facingRight = true;
        if (this.vx < 0) this.facingRight = false;

        // Buscar residuos (comida en el fondo)
        let target = null;
        let closestDist = 10000;
        
        // Solo buscar comida si NO estamos huyendo
        if (distM >= 100) {
            for (const food of foods) {
                // Solo comida que haya tocado fondo y no esté comida
                if (food.active && !food.eaten && food.y >= gameH - 30) {
                    const dx = food.x - this.x;
                    const dy = food.y - this.y; // dy será pequeño
                    const distSq = dx*dx + dy*dy;
                    
                    if (distSq < 25000 && distSq < closestDist) { // Rango visión
                        closestDist = distSq;
                        target = food;
                    }
                }
            }

            if (target) {
                const dx = target.x - this.x;
                // Ir hacia la comida
                if (dx > 5) this.vx = 0.05;
                else if (dx < -5) this.vx = -0.05;
                else {
                    // Comer
                    target.eaten = true;
                    target.active = false;
                }
            } else {
                // Patrulla aleatoria
                if (Math.random() < 0.01) {
                    this.vx = (Math.random() - 0.5) * 0.05;
                }
            }
        }
    }

    draw(ctx, shrimpImg) {
        ctx.save();
        ctx.translate(this.x + this.size/2, this.y + this.size/2);
        
        if (!this.facingRight) {
            ctx.scale(-1, 1);
        }

        try {
            ctx.drawImage(shrimpImg, -this.size/2, -this.size/2, this.size, this.size);
        } catch (e) {
            ctx.fillStyle = 'pink';
            ctx.fillRect(-this.size/2, -this.size/2, this.size, this.size/2);
        }
        ctx.restore();
    }
}

// Iniciar juego cuando cargue la página
window.onload = () => {
    new Game();
};
