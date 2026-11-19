(() => {
  window.__savedFetch = window.fetch.bind(window);
  window.__oemWriteRequests = [];
  window.fetch = (input, init = {}) => {
    const url = String(input);
    const method = init.method || 'GET';
    const json = (data, status = 200) => Promise.resolve(
      new Response(JSON.stringify(data), {
        status,
        headers: {'Content-Type': 'application/json'}
      })
    );
    if (url === '/api/v1/mobile/profiles' && method === 'GET') {
      return json({success:true, data:{profiles:[], capacity:null}});
    }
    if (url === '/api/v1/mobile/profiles/create' && method === 'POST') {
      const body = JSON.parse(init.body);
      window.__oemWriteRequests.push({url, method, body});
      const id = 'JingCang_Test_API' + body.apiLevel + '_' + body.imageId.split(';')[2] + '_' + body.imageId.split(';')[3];
      return json({success:true, data:{id}}, 201);
    }
    if (url.startsWith('/api/v1/mobile/profiles/') && url.endsWith('/start') && method === 'POST') {
      window.__oemWriteRequests.push({url, method});
      return json({success:true, data:{status:'starting'}});
    }
    return window.__savedFetch(input, init);
  };
})()