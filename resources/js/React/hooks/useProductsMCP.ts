import { useEffect, useState, useCallback } from 'react';
import { useWebSocket, WebSocketMessage } from './useWebSocket';
import { ListApi, ProductModel } from '@app/js/app.types';

interface ProductsRequestParams {
    limit?: number;
    offset?: number;
    orderBy?: 'id' | 'name' | 'price_times_thousand' | 'created_at';
    orderDirection?: 'asc' | 'desc';
}

interface ProductsResponse {
    rows: ProductModel[];
    count: number;
    limit: number;
    offset: number;
    next: number | null;
    page: number;
    totalPages: number;
    hasMore: boolean;
}

interface UseProductsMCPReturn {
    products: ProductsResponse | null;
    loading: boolean;
    error: string | null;
    fetchProducts: (params?: ProductsRequestParams) => void;
    isConnected: boolean;
}

/**
 * Hook personalizado para acessar produtos via MCP Tool (WebSocket)
 * 
 * Este hook utiliza o Model Context Protocol (MCP) para buscar produtos
 * cadastrados no sistema através de WebSocket, seguindo o padrão arquitetural
 * estabelecido no projeto.
 * 
 * @param url - URL do WebSocket server (exemplo: 'ws://localhost:3000/ws')
 * @returns Objeto contendo produtos, estado de loading, erro e função para buscar produtos
 */
export const useProductsMCP = (url: string): UseProductsMCPReturn => {
    const [products, setProducts] = useState<ProductsResponse | null>(null);
    const [loading, setLoading] = useState<boolean>(false);
    const [error, setError] = useState<string | null>(null);

    // Usar o hook WebSocket existente
    const { sendMessage, lastMessage, isConnected } = useWebSocket({ url });

    // Processar mensagens recebidas do WebSocket
    useEffect(() => {
        if (!lastMessage) return;

        switch (lastMessage.type) {
            case 'products_response':
                // Resposta bem-sucedida com produtos
                setProducts(lastMessage.data as ProductsResponse);
                setLoading(false);
                setError(null);
                console.log('MCP Tool: Produtos recebidos', lastMessage.data);
                break;

            case 'products_error':
                // Erro ao buscar produtos
                setError(lastMessage.error || 'Erro ao buscar produtos');
                setLoading(false);
                setProducts(null);
                console.error('MCP Tool: Erro', lastMessage.error);
                break;

            default:
                // Ignorar outros tipos de mensagens
                break;
        }
    }, [lastMessage]);

    /**
     * Função para buscar produtos via MCP Tool
     * Envia uma mensagem 'get_products' através do WebSocket
     * 
     * @param params - Parâmetros opcionais de consulta (limit, offset, orderBy, orderDirection)
     */
    const fetchProducts = useCallback((params: ProductsRequestParams = {}) => {
        if (!isConnected) {
            setError('WebSocket não está conectado');
            console.warn('MCP Tool: WebSocket não conectado');
            return;
        }

        setLoading(true);
        setError(null);

        const message: WebSocketMessage = {
            type: 'get_products',
            limit: params.limit || 100,
            offset: params.offset || 0,
            orderBy: params.orderBy || 'id',
            orderDirection: params.orderDirection || 'asc'
        };

        sendMessage(message);
        console.log('MCP Tool: Solicitando produtos', params);
    }, [isConnected, sendMessage]);

    return {
        products,
        loading,
        error,
        fetchProducts,
        isConnected
    };
};
