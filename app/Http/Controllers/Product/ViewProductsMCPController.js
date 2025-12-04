export default async function ViewProductsMCPController(request, response) {
    return response.render('products-mcp', { 
        title: 'Produtos via MCP Tool',
        description: 'Listagem de produtos usando Model Context Protocol via WebSocket'
    });
}
