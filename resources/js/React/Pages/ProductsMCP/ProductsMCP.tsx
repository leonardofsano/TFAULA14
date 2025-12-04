import { useEffect, useState } from "react";
import { useProductsMCP } from "../../hooks/useProductsMCP";
import { ProductModel } from "@app/js/app.types";

/**
 * Componente de demonstração da MCP Tool para produtos
 * 
 * Este componente utiliza a ferramenta MCP (Model Context Protocol) 
 * através de WebSocket para buscar produtos cadastrados no sistema.
 * 
 * A tool segue o mesmo padrão arquitetural das outras ferramentas
 * desenvolvidas durante o curso, utilizando mensagens tipadas e
 * mantendo a estrutura de comunicação estabelecida.
 */
export default function ProductsMCP() {
    // Determinar a URL do WebSocket baseado no ambiente
    const wsProtocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${wsProtocol}//${window.location.host}/ws`;

    // Usar o hook customizado da MCP Tool
    const { products, loading, error, fetchProducts, isConnected } = useProductsMCP(wsUrl);

    // Estados para controle de paginação e ordenação
    const [currentPage, setCurrentPage] = useState(1);
    const [itemsPerPage] = useState(10);
    const [orderBy, setOrderBy] = useState<'id' | 'name' | 'price_times_thousand' | 'created_at'>('id');
    const [orderDirection, setOrderDirection] = useState<'asc' | 'desc'>('asc');

    // Buscar produtos quando o componente é montado
    useEffect(() => {
        if (isConnected) {
            handleFetchProducts();
        }
    }, [isConnected, currentPage, orderBy, orderDirection]);

    const handleFetchProducts = () => {
        const offset = (currentPage - 1) * itemsPerPage;
        fetchProducts({
            limit: itemsPerPage,
            offset: offset,
            orderBy: orderBy,
            orderDirection: orderDirection
        });
    };

    const formatPrice = (priceTimesThousand: number): string => {
        return `R$ ${(priceTimesThousand / 1000).toFixed(2)}`.replace('.', ',');
    };

    const formatDate = (dateInput: Date | string): string => {
        const date = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
        return date.toLocaleDateString('pt-BR');
    };

    const handleSort = (field: typeof orderBy) => {
        if (orderBy === field) {
            // Alternar direção se o campo for o mesmo
            setOrderDirection(orderDirection === 'asc' ? 'desc' : 'asc');
        } else {
            // Novo campo, começar com ascendente
            setOrderBy(field);
            setOrderDirection('asc');
        }
        setCurrentPage(1); // Resetar para primeira página
    };

    const handlePageChange = (newPage: number) => {
        setCurrentPage(newPage);
    };

    return (
        <div className="container mt-4">
            <div className="row">
                <div className="col-12">
                    <div className="card shadow-sm">
                        <div className="card-header bg-primary text-white">
                            <h4 className="mb-0">
                                <i className="fas fa-cube me-2"></i>
                                Produtos via MCP Tool (WebSocket)
                            </h4>
                            <small className="d-block mt-1">
                                Esta lista é carregada através da ferramenta MCP desenvolvida
                            </small>
                        </div>
                        <div className="card-body">
                            {/* Status da conexão */}
                            <div className="alert alert-info mb-3">
                                <i className={`fas fa-circle me-2 ${isConnected ? 'text-success' : 'text-danger'}`}></i>
                                <strong>WebSocket:</strong> {isConnected ? 'Conectado' : 'Desconectado'}
                            </div>

                            {/* Controles de ordenação */}
                            <div className="row mb-3">
                                <div className="col-md-6">
                                    <label className="form-label">Ordenar por:</label>
                                    <div className="btn-group w-100" role="group">
                                        <button 
                                            className={`btn ${orderBy === 'id' ? 'btn-primary' : 'btn-outline-primary'}`}
                                            onClick={() => handleSort('id')}
                                        >
                                            ID {orderBy === 'id' && (orderDirection === 'asc' ? '↑' : '↓')}
                                        </button>
                                        <button 
                                            className={`btn ${orderBy === 'name' ? 'btn-primary' : 'btn-outline-primary'}`}
                                            onClick={() => handleSort('name')}
                                        >
                                            Nome {orderBy === 'name' && (orderDirection === 'asc' ? '↑' : '↓')}
                                        </button>
                                        <button 
                                            className={`btn ${orderBy === 'price_times_thousand' ? 'btn-primary' : 'btn-outline-primary'}`}
                                            onClick={() => handleSort('price_times_thousand')}
                                        >
                                            Preço {orderBy === 'price_times_thousand' && (orderDirection === 'asc' ? '↑' : '↓')}
                                        </button>
                                        <button 
                                            className={`btn ${orderBy === 'created_at' ? 'btn-primary' : 'btn-outline-primary'}`}
                                            onClick={() => handleSort('created_at')}
                                        >
                                            Data {orderBy === 'created_at' && (orderDirection === 'asc' ? '↑' : '↓')}
                                        </button>
                                    </div>
                                </div>
                                <div className="col-md-6 d-flex align-items-end">
                                    <button 
                                        className="btn btn-success w-100"
                                        onClick={handleFetchProducts}
                                        disabled={!isConnected || loading}
                                    >
                                        <i className="fas fa-sync-alt me-2"></i>
                                        Atualizar Produtos
                                    </button>
                                </div>
                            </div>

                            {/* Estado de carregamento */}
                            {loading && (
                                <div className="text-center py-5">
                                    <div className="spinner-border text-primary" role="status">
                                        <span className="visually-hidden">Carregando...</span>
                                    </div>
                                    <p className="mt-2">Buscando produtos via MCP Tool...</p>
                                </div>
                            )}

                            {/* Erro */}
                            {error && (
                                <div className="alert alert-danger">
                                    <i className="fas fa-exclamation-triangle me-2"></i>
                                    {error}
                                </div>
                            )}

                            {/* Lista de produtos */}
                            {!loading && !error && products && (
                                <>
                                    <div className="table-responsive">
                                        <table className="table table-hover">
                                            <thead className="table-light">
                                                <tr>
                                                    <th>ID</th>
                                                    <th>Nome</th>
                                                    <th>Preço</th>
                                                    <th>Data de Cadastro</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {products.rows.length === 0 ? (
                                                    <tr>
                                                        <td colSpan={4} className="text-center py-4">
                                                            <i className="fas fa-inbox fa-3x text-muted mb-3"></i>
                                                            <p className="text-muted">Nenhum produto cadastrado</p>
                                                        </td>
                                                    </tr>
                                                ) : (
                                                    products.rows.map((product: ProductModel) => (
                                                        <tr key={product.id}>
                                                            <td>
                                                                <span className="badge bg-primary">#{product.id}</span>
                                                            </td>
                                                            <td className="fw-semibold">{product.name}</td>
                                                            <td className="text-success fw-bold">
                                                                {formatPrice(product.price_times_thousand)}
                                                            </td>
                                                            <td className="text-muted">
                                                                {formatDate(product.created_at)}
                                                            </td>
                                                        </tr>
                                                    ))
                                                )}
                                            </tbody>
                                        </table>
                                    </div>

                                    {/* Informações de paginação */}
                                    {products.count > 0 && (
                                        <div className="d-flex justify-content-between align-items-center mt-3">
                                            <div>
                                                <small className="text-muted">
                                                    Exibindo {products.rows.length} de {products.count} produtos
                                                    (Página {products.page} de {products.totalPages})
                                                </small>
                                            </div>
                                            <nav>
                                                <ul className="pagination mb-0">
                                                    <li className={`page-item ${currentPage === 1 ? 'disabled' : ''}`}>
                                                        <button 
                                                            className="page-link"
                                                            onClick={() => handlePageChange(currentPage - 1)}
                                                            disabled={currentPage === 1}
                                                        >
                                                            Anterior
                                                        </button>
                                                    </li>
                                                    
                                                    {/* Páginas */}
                                                    {Array.from({ length: Math.min(5, products.totalPages) }, (_, i) => {
                                                        const pageNum = i + 1;
                                                        return (
                                                            <li key={pageNum} className={`page-item ${currentPage === pageNum ? 'active' : ''}`}>
                                                                <button 
                                                                    className="page-link"
                                                                    onClick={() => handlePageChange(pageNum)}
                                                                >
                                                                    {pageNum}
                                                                </button>
                                                            </li>
                                                        );
                                                    })}

                                                    <li className={`page-item ${currentPage === products.totalPages ? 'disabled' : ''}`}>
                                                        <button 
                                                            className="page-link"
                                                            onClick={() => handlePageChange(currentPage + 1)}
                                                            disabled={currentPage === products.totalPages}
                                                        >
                                                            Próxima
                                                        </button>
                                                    </li>
                                                </ul>
                                            </nav>
                                        </div>
                                    )}
                                </>
                            )}
                        </div>
                    </div>

                    {/* Card informativo */}
                    <div className="card mt-4 border-info">
                        <div className="card-body">
                            <h5 className="card-title">
                                <i className="fas fa-info-circle me-2 text-info"></i>
                                Sobre esta MCP Tool
                            </h5>
                            <p className="card-text">
                                Esta ferramenta MCP (Model Context Protocol) foi desenvolvida seguindo
                                o padrão arquitetural do projeto. Ela permite:
                            </p>
                            <ul>
                                <li>Acesso aos produtos cadastrados via WebSocket</li>
                                <li>Paginação e ordenação dos dados</li>
                                <li>Estrutura padronizada de mensagens (type, data, timestamp)</li>
                                <li>Tratamento de erros consistente</li>
                                <li>Integração com a arquitetura existente do sistema</li>
                            </ul>
                            <p className="mb-0 text-muted">
                                <small>
                                    <strong>Mensagens suportadas:</strong> get_products, products_response, products_error
                                </small>
                            </p>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}
