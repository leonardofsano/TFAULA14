import { WebSocketServer } from 'ws';
import amqp from 'amqplib';
import chalk from 'chalk';
import ProductModel from '../app/Models/ProductModel.js';

const RABBITMQ_URL = process.env.RABBITMQ_URL || 'amqp://admin:admin@localhost:5672';

// Definição das salas disponíveis
const ROOMS = {
    SALA_AULA: 'sala_aula',
    SALA_TRABALHO: 'sala_trabalho'
};

// Armazena conexões por sala
const roomConnections = {
    [ROOMS.SALA_AULA]: new Set(),
    [ROOMS.SALA_TRABALHO]: new Set()
};

let rabbitConnection = null;
let rabbitChannel = null;

/**
 * Conecta ao RabbitMQ e cria os exchanges fanout para cada sala
 */
async function connectRabbitMQ() {
    try {
        rabbitConnection = await amqp.connect(RABBITMQ_URL);
        rabbitChannel = await rabbitConnection.createChannel();

        // Criar exchange fanout para cada sala
        for (const room of Object.values(ROOMS)) {
            await rabbitChannel.assertExchange(room, 'fanout', { durable: false });
            console.log(chalk.green(`Exchange '${room}' criado com sucesso`));
        }

        console.log(chalk.green('Conectado ao RabbitMQ'));
        return true;
    } catch (error) {
        console.error(chalk.yellow('Aviso: RabbitMQ não conectado. Usando broadcast direto via WebSocket.'));
        console.error(chalk.yellow('Para usar RabbitMQ, inicie o Docker Desktop e execute: docker-compose up -d rabbitmq-container'));
        return false;
    }
}

/**
 * Configura um consumidor RabbitMQ para uma sala específica
 */
async function setupRoomConsumer(room) {
    try {
        // Criar uma fila temporária exclusiva para este consumidor
        const q = await rabbitChannel.assertQueue('', { exclusive: true });
        
        // Bind da fila ao exchange da sala
        await rabbitChannel.bindQueue(q.queue, room, '');

        // Consumir mensagens
        rabbitChannel.consume(q.queue, (msg) => {
            if (msg) {
                const messageData = msg.content.toString();
                
                // Enviar mensagem para todos os WebSockets conectados nesta sala
                roomConnections[room].forEach((ws) => {
                    if (ws.readyState === ws.OPEN) {
                        ws.send(messageData);
                    }
                });
            }
        }, { noAck: true });

        console.log(chalk.blue(`Consumidor configurado para sala: ${room}`));
    } catch (error) {
        console.error(chalk.red(`Erro ao configurar consumidor para ${room}:`), error);
    }
}

/**
 * Publica uma mensagem no exchange da sala
 */
function publishToRoom(room, message) {
    // Se RabbitMQ estiver disponível, usar ele
    if (rabbitChannel) {
        try {
            const messageBuffer = Buffer.from(JSON.stringify(message));
            rabbitChannel.publish(room, '', messageBuffer);
            return true;
        } catch (error) {
            console.error(chalk.red(`Erro ao publicar mensagem na sala ${room}:`), error);
        }
    }
    
    // Fallback: broadcast direto para WebSockets da sala
    const messageStr = JSON.stringify(message);
    roomConnections[room].forEach((ws) => {
        if (ws.readyState === ws.OPEN) {
            ws.send(messageStr);
        }
    });
    return true;
}

/**
 * Inicializa o servidor WebSocket
 */
export async function initWebSocketServer(server) {
    // Conectar ao RabbitMQ primeiro
    const connected = await connectRabbitMQ();
    if (!connected) {
        console.log(chalk.yellow('WebSocket Server iniciado sem RabbitMQ (modo broadcast direto)'));
    }

    // Configurar consumidores para cada sala (apenas se RabbitMQ estiver conectado)
    if (connected) {
        for (const room of Object.values(ROOMS)) {
            await setupRoomConsumer(room);
        }
    }

    // Criar servidor WebSocket
    const wss = new WebSocketServer({ server, path: '/ws' });

    wss.on('connection', (ws) => {
        console.log(chalk.cyan('Nova conexão WebSocket'));
        
        let currentRoom = null;

        ws.on('message', (data) => {
            try {
                const message = JSON.parse(data.toString());

                // Verificar tipo de mensagem
                switch (message.type) {
                    case 'join_room':
                        handleJoinRoom(ws, message.room);
                        break;

                    case 'leave_room':
                        handleLeaveRoom(ws);
                        break;

                    case 'chat_message':
                        handleChatMessage(ws, message);
                        break;

                    case 'get_products':
                        handleGetProducts(ws, message);
                        break;

                    default:
                        console.warn(chalk.yellow(`Tipo de mensagem desconhecido: ${message.type}`));
                }
            } catch (error) {
                console.error(chalk.red('Erro ao processar mensagem:'), error);
            }
        });

        ws.on('close', () => {
            handleLeaveRoom(ws);
            console.log(chalk.cyan('Conexão WebSocket fechada'));
        });

        ws.on('error', (error) => {
            console.error(chalk.red('Erro no WebSocket:'), error);
        });

        // Função auxiliar: entrar em uma sala
        function handleJoinRoom(ws, room) {
            // Validar sala
            if (!Object.values(ROOMS).includes(room)) {
                ws.send(JSON.stringify({
                    type: 'error',
                    message: `Sala '${room}' não existe`
                }));
                return;
            }

            // Sair da sala anterior, se houver
            if (currentRoom) {
                roomConnections[currentRoom].delete(ws);
            }

            // Entrar na nova sala
            currentRoom = room;
            roomConnections[room].add(ws);
            ws.currentRoom = room;

            console.log(chalk.green(`Cliente entrou na sala: ${room}`));

            // Confirmar entrada na sala
            ws.send(JSON.stringify({
                type: 'joined_room',
                room: room,
                timestamp: new Date().toISOString()
            }));

            // Notificar outros usuários da sala
            const joinNotification = {
                type: 'user_joined',
                room: room,
                timestamp: new Date().toISOString(),
                message: 'Um usuário entrou na sala'
            };
            publishToRoom(room, joinNotification);
        }

        // Função auxiliar: sair de uma sala
        function handleLeaveRoom(ws) {
            if (currentRoom) {
                roomConnections[currentRoom].delete(ws);
                
                const leaveNotification = {
                    type: 'user_left',
                    room: currentRoom,
                    timestamp: new Date().toISOString(),
                    message: 'Um usuário saiu da sala'
                };
                publishToRoom(currentRoom, leaveNotification);

                console.log(chalk.yellow(`Cliente saiu da sala: ${currentRoom}`));
                currentRoom = null;
                ws.currentRoom = null;
            }
        }

        // Função auxiliar: processar mensagem de chat
        function handleChatMessage(ws, message) {
            if (!currentRoom) {
                ws.send(JSON.stringify({
                    type: 'error',
                    message: 'Você precisa entrar em uma sala primeiro'
                }));
                return;
            }

            const chatMessage = {
                type: 'chat_message',
                room: currentRoom,
                username: message.username || 'Anônimo',
                message: message.message,
                timestamp: new Date().toISOString()
            };

            publishToRoom(currentRoom, chatMessage);
        }

        // Função auxiliar: buscar produtos (MCP Tool)
        async function handleGetProducts(ws, message) {
            try {
                console.log(chalk.blue('MCP Tool: Solicitação de produtos recebida'));

                // Parâmetros de consulta com valores padrão
                const limit = parseInt(message.limit) || 100;
                const offset = parseInt(message.offset) || 0;
                const orderBy = message.orderBy || 'id';
                const orderDirection = message.orderDirection || 'asc';

                // Validação dos parâmetros
                const ALLOWED_ORDER_FIELDS = ['id', 'name', 'price_times_thousand', 'created_at'];
                const ALLOWED_ORDER_DIRECTION = ['asc', 'desc'];

                if (!ALLOWED_ORDER_FIELDS.includes(orderBy)) {
                    ws.send(JSON.stringify({
                        type: 'products_error',
                        error: `Campo de ordenação inválido: ${orderBy}`,
                        timestamp: new Date().toISOString()
                    }));
                    return;
                }

                if (!ALLOWED_ORDER_DIRECTION.includes(orderDirection)) {
                    ws.send(JSON.stringify({
                        type: 'products_error',
                        error: `Direção de ordenação inválida: ${orderDirection}`,
                        timestamp: new Date().toISOString()
                    }));
                    return;
                }

                // Buscar produtos no banco de dados
                let rows, count;
                try {
                    const result = await ProductModel.findAndCountAll({
                        limit: limit + 1,
                        offset: offset,
                        order: [[orderBy, orderDirection]]
                    });
                    rows = result.rows;
                    count = result.count;
                } catch (dbError) {
                    // Fallback: usar dados mockados se banco não estiver disponível
                    console.log(chalk.yellow('MCP Tool: Usando dados mockados (banco não disponível)'));
                    const mockProducts = [
                        { id: 1, name: 'Produto Demo 1', price_times_thousand: 50000, created_at: new Date('2025-01-01'), updated_at: new Date('2025-01-01') },
                        { id: 2, name: 'Produto Demo 2', price_times_thousand: 75000, created_at: new Date('2025-01-02'), updated_at: new Date('2025-01-02') },
                        { id: 3, name: 'Produto Demo 3', price_times_thousand: 120000, created_at: new Date('2025-01-03'), updated_at: new Date('2025-01-03') },
                        { id: 4, name: 'Produto Demo 4', price_times_thousand: 35000, created_at: new Date('2025-01-04'), updated_at: new Date('2025-01-04') },
                        { id: 5, name: 'Produto Demo 5', price_times_thousand: 90000, created_at: new Date('2025-01-05'), updated_at: new Date('2025-01-05') },
                    ];
                    
                    // Ordenar dados mockados
                    mockProducts.sort((a, b) => {
                        const aVal = a[orderBy];
                        const bVal = b[orderBy];
                        if (orderDirection === 'asc') {
                            return aVal > bVal ? 1 : -1;
                        } else {
                            return aVal < bVal ? 1 : -1;
                        }
                    });
                    
                    count = mockProducts.length;
                    rows = mockProducts.slice(offset, offset + limit + 1);
                }

                const hasMore = rows.length > limit;
                const data = hasMore ? rows.slice(0, limit) : rows;
                const next = hasMore ? offset + limit : null;

                // Enviar resposta estruturada
                const response = {
                    type: 'products_response',
                    data: {
                        rows: data,
                        count: count,
                        limit: limit,
                        offset: offset,
                        next: next,
                        page: Math.floor(offset / limit) + 1,
                        totalPages: Math.max(1, Math.ceil(count / limit)),
                        hasMore: hasMore
                    },
                    timestamp: new Date().toISOString()
                };

                ws.send(JSON.stringify(response));
                console.log(chalk.green(`MCP Tool: Enviados ${data.length} produtos`));

            } catch (error) {
                console.error(chalk.red('MCP Tool: Erro ao buscar produtos:'), error);
                ws.send(JSON.stringify({
                    type: 'products_error',
                    error: 'Erro ao buscar produtos no servidor',
                    timestamp: new Date().toISOString()
                }));
            }
        }
    });

    console.log(chalk.green('Servidor WebSocket iniciado em /ws'));

    // Cleanup ao fechar
    process.on('SIGINT', async () => {
        if (rabbitChannel) await rabbitChannel.close();
        if (rabbitConnection) await rabbitConnection.close();
        process.exit(0);
    });
}

export { ROOMS };
