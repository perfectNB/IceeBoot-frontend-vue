export interface JavaField {
  fieldName: string
  fieldType: string
  comment: string
  nullable: boolean
  primaryKey: boolean
}

export interface JavaConfig {
  moduleName: string
  packageName: string
  author: string
  tableName: string
  framework: string
}

export const javaOutputs = ['entity', 'mapper', 'service', 'controller', 'dto', 'vo'] as const
export type JavaOutput = typeof javaOutputs[number]

const identifier = /^[A-Za-z_][A-Za-z0-9_]*$/
const reserved = new Set('abstract assert boolean break byte case catch char class const continue default do double else enum extends final finally float for goto if implements import instanceof int interface long native new package private protected public return short static strictfp super switch synchronized this throw throws transient try void volatile while true false null record var yield _'.split(' '))

export function validJavaConfig(config: JavaConfig, fields: JavaField[]) {
  const validName = (name: string) => identifier.test(name) && !reserved.has(name)
  return validName(config.moduleName) && config.packageName.split('.').every(validName)
    && (!config.tableName || identifier.test(config.tableName)) && fields.length > 0
    && fields.every(f => validName(f.fieldName)) && fields.filter(f => f.primaryKey).length <= 1
    && new Set(fields.map(f => cap(f.fieldName))).size === fields.length
}

function cap(value: string) { return value[0].toUpperCase() + value.slice(1) }

export function generateJava(config: JavaConfig, fields: JavaField[]): Record<JavaOutput, string> {
  const name = cap(config.moduleName)
  const pkg = config.packageName
  const table = config.tableName || config.moduleName
  const jpa = config.framework === 'jpa'
  const plus = config.framework === 'mybatis-plus'
  const key = fields.find(f => f.primaryKey) ?? fields.find(f => f.fieldName === 'id') ??
    { fieldName: 'id', fieldType: 'Long', primaryKey: true, nullable: false, comment: '' }
  const all = fields.includes(key) ? fields : [key, ...fields]
  const editable = all.filter(f => f !== key)
  const keyName = key.fieldName
  const keyType = key.fieldType
  const numeric = ['Integer', 'Long'].includes(keyType)
  const imports = (items: JavaField[]) => {
    const types = new Set(items.map(f => f.fieldType))
    return [types.has('Date') && 'import java.util.Date;', types.has('BigDecimal') && 'import java.math.BigDecimal;'].filter((entry): entry is string => typeof entry === 'string')
  }
  const source = (group: string, deps: string[], body: string) => [
    `package ${pkg}.${group};`, '', ...deps, '',
    ...(config.author ? [`// Author: ${config.author.replace(/[\r\n\\]/g, ' ')}`] : []), body, ''
  ].join('\n')
  function bean(group: string, suffix: string, properties: JavaField[], entity = false) {
    const deps = imports(properties)
    if (entity && jpa) deps.push('import jakarta.persistence.*;')
    if (entity && plus) deps.push('import com.baomidou.mybatisplus.annotation.*;')
    const annotations = !entity ? '' : jpa ? `@Entity\n@Table(name = "${table}")\n` : plus ? `@TableName("${table}")\n` : ''
    const declarations = properties.map(field => {
      const meta = []
      if (field.comment) meta.push(`    // ${field.comment.replace(/[\r\n\\]/g, ' ')}`)
      if (entity && field === key) {
        if (jpa) {
          meta.push('    @Id')
          if (numeric) meta.push('    @GeneratedValue(strategy = GenerationType.IDENTITY)')
        }
        if (plus) meta.push(`    @TableId(value = "${keyName}", type = IdType.${numeric ? 'AUTO' : 'INPUT'})`)
      }
      if (entity && jpa) meta.push(`    @Column(name = "${field.fieldName}", nullable = ${field.nullable && field !== key})`)
      if (entity && plus && field !== key) meta.push(`    @TableField("${field.fieldName}")`)
      return [...meta, `    private ${field.fieldType} ${field.fieldName};`].join('\n')
    }).join('\n\n')
    const accessors = properties.map(f => `    public ${f.fieldType} get${cap(f.fieldName)}() { return ${f.fieldName}; }
    public void set${cap(f.fieldName)}(${f.fieldType} value) { this.${f.fieldName} = value; }`).join('\n\n')
    return source(group, deps, `${annotations}public class ${name}${suffix} {\n${declarations}\n\n${accessors}\n}`)
  }
  const coreImport = `import ${pkg}.entity.${name};`
  const dep = (group: string, type: string) => `import ${pkg}.${group}.${name}${type};`
  const mapperName = `${name}Mapper`
  const inserted = numeric ? editable : all
  const mapperBody = jpa
    ? `public interface ${mapperName} extends JpaRepository<${name}, ${keyType}> {}`
    : plus ? `@Mapper\npublic interface ${mapperName} extends BaseMapper<${name}> {}`
    : `@Mapper
public interface ${mapperName} {
    @Select("SELECT * FROM ${table}")
    List<${name}> selectAll();

    @Select("SELECT * FROM ${table} WHERE ${keyName} = #{id}")
    ${name} selectById(@Param("id") ${keyType} id);

    @Insert("INSERT INTO ${table} (${inserted.map(f => f.fieldName).join(', ')}) VALUES (${inserted.map(f => '#{' + f.fieldName + '}').join(', ')})")
${numeric ? `    @Options(useGeneratedKeys = true, keyProperty = "${keyName}")\n` : ''}    int insert(${name} value);

    @Update("UPDATE ${table} SET ${editable.length ? editable.map(f => `${f.fieldName} = #{${f.fieldName}}`).join(', ') : keyName + ' = ' + keyName} WHERE ${keyName} = #{${keyName}}")
    int update(${name} value);

    @Delete("DELETE FROM ${table} WHERE ${keyName} = #{id}")
    int deleteById(@Param("id") ${keyType} id);
}`
  const mapper = source('mapper', [coreImport, ...imports([key]), ...(jpa
    ? ['import org.springframework.data.jpa.repository.JpaRepository;']
    : plus ? ['import com.baomidou.mybatisplus.core.mapper.BaseMapper;', 'import org.apache.ibatis.annotations.Mapper;']
      : ['import org.apache.ibatis.annotations.*;', 'import java.util.List;'])], mapperBody)
  const service = source('service', [coreImport, dep('mapper', 'Mapper'), ...imports([key]),
    'import org.springframework.stereotype.Service;', 'import java.util.List;'], `@Service
public class ${name}Service {
    private final ${mapperName} mapper;

    public ${name}Service(${mapperName} mapper) { this.mapper = mapper; }
    public List<${name}> getAll() { return mapper.${jpa ? 'findAll()' : plus ? 'selectList(null)' : 'selectAll()'}; }
    public ${name} getById(${keyType} id) { return mapper.${jpa ? 'findById(id).orElse(null)' : 'selectById(id)'}; }
    public ${name} create(${name} value) { ${jpa ? 'return mapper.save(value);' : 'mapper.insert(value); return value;'} }
    public ${name} update(${name} value) { ${jpa ? 'return mapper.save(value);' : plus ? 'mapper.updateById(value); return value;' : 'mapper.update(value); return value;'} }
    public void deleteById(${keyType} id) { mapper.deleteById(id); }
}`)
  const controller = source('controller', [coreImport, dep('service', 'Service'), ...imports([key]),
    'import org.springframework.web.bind.annotation.*;', 'import java.util.List;'], `@RestController
@RequestMapping("/api/${config.moduleName}")
public class ${name}Controller {
    private final ${name}Service service;

    public ${name}Controller(${name}Service service) { this.service = service; }

    @GetMapping
    public List<${name}> getAll() { return service.getAll(); }

    @GetMapping("/{id}")
    public ${name} getById(@PathVariable("id") ${keyType} id) { return service.getById(id); }

    @PostMapping
    public ${name} create(@RequestBody ${name} value) { return service.create(value); }

    @PutMapping("/{id}")
    public ${name} update(@PathVariable("id") ${keyType} id, @RequestBody ${name} value) {
        value.set${cap(keyName)}(id);
        return service.update(value);
    }

    @DeleteMapping("/{id}")
    public void delete(@PathVariable("id") ${keyType} id) { service.deleteById(id); }
}`)
  return { entity: bean('entity', '', all, true), mapper, service, controller,
    dto: bean('dto', 'DTO', editable), vo: bean('vo', 'VO', all) }
}
