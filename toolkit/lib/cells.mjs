// Use the r188 indexed and ordered transparent dispatch sites. The same static material,
// renderer bindings, vertex shader, fragment shader and render state
// serve a single cell and a list of cells with identity transforms.
// Leave all third-party files intact; the desktop build processes the
// locked MIT module in memory. Decline unknown layouts, fall back to
// stock rendering when a browser lacks WEBGL_multi_draw.
export function withCells(source){
 const dispatch="if ( object.isBatchedMesh ) {\n\n\t\t\t\tif ( ! extensions.get( 'WEBGL_multi_draw' ) ) {"
 const start='this.isWebGLRenderer = true;'
 const ordered="if ( object.layers.test( camera.layers ) ) {\n\n\t\t\t\t\trenderObject( object, scene, camera, geometry, material, group );"
 if([dispatch,start,ordered].some(s=>source.split(s).length!==2))return source
 return source.replace(start,start+' this.worldCells = true;')
     .replace(ordered,`if ( object.layers.test( camera.layers ) ) {
                 if ( object.worldPanes && overrideMaterial === null ) {
                      const packed = object.worldPanes( renderList, i, camera );
                      if ( packed ) {
                          renderObject( packed, scene, camera, objects.update( packed ), packed.material, null );
                          i += packed.worldCells.count - 1;
                          continue;
                      }
                 }
                 renderObject( object, scene, camera, geometry, material, group );`)
     .replace(dispatch,`if ( object.worldCells !== undefined ) {
          const cells = object.worldCells;
          renderer.renderMultiDraw( cells.starts, cells.counts, cells.count );
       } else `+dispatch)
}